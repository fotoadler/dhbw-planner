package de.dhbw.raplaplan;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.util.AtomicFile;
import android.util.Base64;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AlertDialog;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "DualisDocumentPreview")
public final class DualisDocumentPreviewPlugin extends Plugin {
    private static final int MAX_BASE64_LENGTH = 27_962_028;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Preview active;

    @Override
    public void load() {
        File[] files = previewDirectory().listFiles();
        if (files != null) for (File file : files) file.delete();
    }

    @PluginMethod
    public void cacheRead(PluginCall call) {
        worker.execute(() -> {
            try {
                File file = cachePath(call, false);
                JSObject result = new JSObject();
                boolean exists = file.isFile() && file.length() > 0;
                result.put("exists", exists);
                if (exists && !Boolean.TRUE.equals(call.getBoolean("existsOnly", false))) {
                    byte[] bytes = new AtomicFile(file).readFully();
                    String value = file.getName().equals("index") ? new String(bytes, StandardCharsets.UTF_8)
                            : Base64.encodeToString(bytes, Base64.NO_WRAP);
                    result.put("value", value);
                }
                call.resolve(result);
            } catch (IOException | RuntimeException error) {
                call.reject("Der Dokumentenspeicher ist gerade nicht lesbar.");
            }
        });
    }

    @PluginMethod
    public void cacheWrite(PluginCall call) {
        worker.execute(() -> {
            try {
                File path = cachePath(call, false);
                String value = call.getString("value");
                if (value == null) throw new IOException("Missing value");
                boolean isIndex = path.getName().equals("index");
                byte[] bytes;
                if (isIndex) {
                    bytes = value.getBytes(StandardCharsets.UTF_8);
                } else {
                    if (value.length() > MAX_BASE64_LENGTH || !value.startsWith("JVBERi0")) {
                        throw new IOException("Invalid PDF");
                    }
                    bytes = Base64.decode(value, Base64.NO_WRAP);
                }
                AtomicFile file = new AtomicFile(path);
                FileOutputStream output = file.startWrite();
                try {
                    output.write(bytes);
                    file.finishWrite(output);
                } catch (IOException | RuntimeException error) {
                    file.failWrite(output);
                    throw error;
                }
                call.resolve();
            } catch (IOException | RuntimeException error) {
                call.reject("Das Dokument konnte nicht lokal gespeichert werden.");
            }
        });
    }

    @PluginMethod
    public void cacheRemove(PluginCall call) {
        worker.execute(() -> {
            try {
                File path = cachePath(call, true);
                if (call.getString("key") == null) {
                    File[] files = path.listFiles();
                    if (files != null) for (File file : files) {
                        if (!file.delete()) throw new IOException("Cannot remove document");
                    }
                    if (path.exists() && !path.delete()) throw new IOException("Cannot remove document directory");
                } else {
                    new AtomicFile(path).delete();
                }
                call.resolve();
            } catch (IOException | RuntimeException error) {
                call.reject("Der Dokumentenspeicher konnte nicht geleert werden.");
            }
        });
    }

    private File cachePath(PluginCall call, boolean allowDirectory) throws IOException {
        String scope = call.getString("scope");
        if (scope == null || !scope.matches("[a-f0-9]{64}")) throw new IOException("Invalid cache scope");
        File directory = new File(new File(getContext().getNoBackupFilesDir(), "dualis-documents"), scope);
        String key = call.getString("key");
        if (allowDirectory && key == null) return directory;
        if (key == null || !(key.equals("index") || key.matches("[a-f0-9]{64}"))) {
            throw new IOException("Invalid cache key");
        }
        return new File(directory, key);
    }

    @PluginMethod
    public void open(PluginCall call) {
        String title = call.getString("title");
        String encoded = call.getString("base64");
        if (title == null || encoded == null || encoded.length() > MAX_BASE64_LENGTH || !encoded.startsWith("JVBERi0")) {
            call.reject("Das Dokument ist kein lesbares PDF.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (active != null || getActivity().isFinishing()) {
                call.reject("Vorschau gerade nicht verfügbar.");
                return;
            }
            Preview preview = new Preview(title, call);
            active = preview;
            int width = Math.min(1440, getContext().getResources().getDisplayMetrics().widthPixels);
            worker.execute(() -> prepare(preview, encoded, width));
        });
    }

    private void prepare(Preview preview, String encoded, int width) {
        try {
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            if (bytes.length < 5 || !new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")) {
                throw new IOException("Invalid PDF signature");
            }
            File directory = previewDirectory();
            if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Could not create preview directory");
            preview.file = File.createTempFile("dualis-", ".pdf", directory);
            try (FileOutputStream output = new FileOutputStream(preview.file)) {
                output.write(bytes);
            }
            Page page = renderPage(preview.file, 0, width);
            getActivity().runOnUiThread(() -> {
                if (active == preview) showPreview(preview, page, width);
            });
        } catch (IOException | RuntimeException error) {
            getActivity().runOnUiThread(() -> finish(preview, "Das PDF konnte nicht geöffnet werden."));
        }
    }

    private void showPreview(Preview preview, Page firstPage, int width) {
        LinearLayout content = new LinearLayout(getActivity());
        content.setOrientation(LinearLayout.VERTICAL);
        ScrollView scroll = new ScrollView(getActivity());
        ImageView image = new ImageView(getActivity());
        image.setAdjustViewBounds(true);
        image.setImageBitmap(firstPage.bitmap);
        image.setContentDescription("PDF-Seite 1 von " + firstPage.count);
        scroll.addView(image, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        int height = (int) (getContext().getResources().getDisplayMetrics().heightPixels * 0.58f);
        content.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height));

        if (firstPage.count > 1) {
            LinearLayout navigation = new LinearLayout(getActivity());
            navigation.setGravity(Gravity.CENTER);
            Button previous = new Button(getActivity());
            previous.setText("Zurück");
            previous.setEnabled(false);
            Button next = new Button(getActivity());
            next.setText("Weiter");
            TextView counter = new TextView(getActivity());
            counter.setText("1 / " + firstPage.count);
            navigation.addView(previous);
            navigation.addView(counter);
            navigation.addView(next);
            content.addView(navigation);

            ViewNavigation controls = new ViewNavigation(scroll, image, previous, next, counter);
            previous.setOnClickListener(view -> movePage(preview, controls, preview.page - 1, width, firstPage.count));
            next.setOnClickListener(view -> movePage(preview, controls, preview.page + 1, width, firstPage.count));
        }

        AlertDialog dialog = new AlertDialog.Builder(getActivity())
                .setTitle(preview.title)
                .setView(content)
                .setNeutralButton("PDF speichern", null)
                .setPositiveButton("Schließen", null)
                .create();
        preview.dialog = dialog;
        dialog.setOnDismissListener(ignored -> finish(preview, null));
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(ignored -> chooseExportDestination(preview));
    }

    private void movePage(Preview preview, ViewNavigation controls, int index, int width, int pageCount) {
        controls.previous.setEnabled(false);
        controls.next.setEnabled(false);
        worker.execute(() -> {
            try {
                Page page = renderPage(preview.file, index, width);
                getActivity().runOnUiThread(() -> {
                    if (active != preview) return;
                    preview.page = index;
                    controls.image.setImageBitmap(page.bitmap);
                    controls.image.setContentDescription("PDF-Seite " + (index + 1) + " von " + pageCount);
                    controls.scroll.scrollTo(0, 0);
                    controls.counter.setText((index + 1) + " / " + pageCount);
                    setPageButtons(controls, index, pageCount);
                });
            } catch (IOException | RuntimeException error) {
                getActivity().runOnUiThread(() -> {
                    if (active != preview) return;
                    setPageButtons(controls, preview.page, pageCount);
                    showMessage("Die Seite konnte nicht angezeigt werden.");
                });
            }
        });
    }

    private void setPageButtons(ViewNavigation controls, int index, int pageCount) {
        controls.previous.setEnabled(index > 0);
        controls.next.setEnabled(index + 1 < pageCount);
    }

    private Page renderPage(File file, int index, int width) throws IOException {
        ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        PdfRenderer renderer;
        try {
            renderer = new PdfRenderer(descriptor);
        } catch (IOException | RuntimeException error) {
            descriptor.close();
            throw error;
        }
        try (PdfRenderer document = renderer; PdfRenderer.Page page = document.openPage(index)) {
            float scale = Math.min((float) width / page.getWidth(), 1900f / page.getHeight());
            Bitmap bitmap = Bitmap.createBitmap(Math.max(1, Math.round(page.getWidth() * scale)),
                    Math.max(1, Math.round(page.getHeight() * scale)), Bitmap.Config.ARGB_8888);
            bitmap.eraseColor(Color.WHITE);
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            return new Page(bitmap, document.getPageCount());
        }
    }

    private void chooseExportDestination(Preview preview) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_TITLE, preview.title.replace('/', '-').replace('\\', '-') + ".pdf");
        try {
            startActivityForResult(preview.call, intent, "savePdf");
        } catch (ActivityNotFoundException error) {
            showMessage("Auf diesem Gerät ist keine Dateiauswahl verfügbar.");
        }
    }

    @ActivityCallback
    private void savePdf(PluginCall call, ActivityResult result) {
        Preview preview = active;
        if (preview == null || preview.call != call || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) return;
        Uri destination = result.getData().getData();
        if (destination == null) return;
        worker.execute(() -> {
            try (FileInputStream input = new FileInputStream(preview.file);
                 OutputStream output = getContext().getContentResolver().openOutputStream(destination)) {
                if (output == null) throw new IOException("Cannot open selected destination");
                byte[] buffer = new byte[8192];
                for (int read; (read = input.read(buffer)) != -1;) output.write(buffer, 0, read);
                getActivity().runOnUiThread(() -> showMessage("PDF gespeichert."));
            } catch (IOException | SecurityException error) {
                getActivity().runOnUiThread(() -> showMessage("Das PDF konnte nicht gespeichert werden."));
            }
        });
    }

    private File previewDirectory() {
        return new File(getContext().getCacheDir(), "dualis-pdf-preview");
    }

    private void finish(Preview preview, String error) {
        if (active != preview) return;
        active = null;
        worker.execute(() -> {
            if (preview.file != null) preview.file.delete();
        });
        if (error == null) preview.call.resolve();
        else preview.call.reject(error);
    }

    private void showMessage(String message) {
        Toast.makeText(getContext(), message, Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void handleOnDestroy() {
        if (active != null) {
            Preview preview = active;
            if (preview.dialog != null) preview.dialog.dismiss();
            finish(preview, null);
        }
        worker.shutdown();
        super.handleOnDestroy();
    }

    private static final class Preview {
        final String title;
        final PluginCall call;
        File file;
        int page;
        AlertDialog dialog;

        Preview(String title, PluginCall call) {
            this.title = title;
            this.call = call;
        }
    }

    private record Page(Bitmap bitmap, int count) {}
    private record ViewNavigation(ScrollView scroll, ImageView image, Button previous, Button next, TextView counter) {}
}
