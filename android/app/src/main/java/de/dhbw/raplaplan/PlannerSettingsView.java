package de.dhbw.raplaplan;

import android.app.TimePickerDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.text.InputType;
import android.text.Layout;
import android.text.TextUtils;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.Button;
import android.widget.Toast;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.widget.AppCompatImageButton;
import androidx.appcompat.widget.TooltipCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.AccessibilityDelegateCompat;
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat;
import androidx.core.widget.NestedScrollView;

import com.google.android.material.card.MaterialCardView;
import com.google.android.material.color.MaterialColors;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.materialswitch.MaterialSwitch;
import com.google.android.material.textfield.TextInputEditText;
import com.google.android.material.textfield.TextInputLayout;
import com.google.android.material.textview.MaterialTextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

final class PlannerSettingsView extends NestedScrollView {
    private static final AccessibilityDelegateCompat BUTTON_ROLE = new AccessibilityDelegateCompat() {
        @Override public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfoCompat info) {
            super.onInitializeAccessibilityNodeInfo(host, info);
            info.setClassName(Button.class.getName());
        }
    };
    private final LinearLayout content;
    private final BiConsumer<String, Object> emit;
    private final int ink;
    private final int secondary;
    private final int accent;
    private JSONObject model;
    private String lastSnapshot;
    private AlertDialog raplaDialog;
    private TextInputLayout raplaInput;
    private String pendingRapla;

    PlannerSettingsView(Context context, BiConsumer<String, Object> emit) {
        super(context);
        this.emit = emit;
        ink = color(com.google.android.material.R.attr.colorOnSurface);
        secondary = color(com.google.android.material.R.attr.colorOnSurfaceVariant);
        accent = color(androidx.appcompat.R.attr.colorPrimary);
        setBackgroundColor(color(com.google.android.material.R.attr.colorSurface));
        setFillViewport(true);
        content = new LinearLayout(context);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(8), dp(16), dp(24));
        addView(content);
    }

    void update(JSONObject model) {
        this.model = model;
        String snapshot = model.toString();
        if (snapshot.equals(lastSnapshot)) return;
        lastSnapshot = snapshot;
        if (raplaDialog != null && pendingRapla != null) {
            if (model.optBoolean("raplaError")) {
                raplaInput.setError("Link ungültig — „user“/„file“ oder „key“/„salt“ fehlen.");
            } else if (pendingRapla.equals(model.optString("raplaLink"))) {
                raplaDialog.dismiss();
            }
        }

        int scroll = getScrollY();
        content.removeAllViews();
        LinearLayout schedule = group("Dein Stundenplan");
        JSONArray profiles = model.optJSONArray("profiles");
        if (profiles == null || profiles.length() == 0) {
            note(schedule, model.optString("course"), model.optString("source"), true);
        } else {
            for (int index = 0; index < profiles.length(); index++) {
                JSONObject profile = profiles.optJSONObject(index);
                if (profile == null) continue;
                profileRow(schedule, profile);
            }
        }
        action(schedule, "Kurs hinzufügen", "", () -> send("addCourse", null));
        if (!model.isNull("raplaLink")) action(schedule, "Rapla-Link bearbeiten", "", this::editRapla);
        if (profiles == null || profiles.length() == 0) {
            action(schedule, "Module auswählen", "", () -> send("modules", null));
        }
        if (!model.isNull("updatedAt")) footer("Stundenplan aktualisiert: " + model.optString("updatedAt"));

        LinearLayout general = group("Allgemein");
        choice(general, "Design", "themeMode", "theme", "themeOptions");
        choice(general, "Schriftgröße", "textSize", "textSize", "textSizeOptions");
        choice(general, "Kalenderstart", "defaultCalendarView", "calendarView", "calendarOptions");
        toggle(general, "Online-Termine farblich markieren", "highlightOnlineEvents");
        choice(general, "Mensa-Speiseplan", "mensa", "mensa", "mensaOptions");
        if (!model.isNull("dualisProtection")) {
            boolean enabled = model.optBoolean("dualisProtection");
            action(general, "Dualis mit Gerätesperre schützen", enabled ? "An" : "Aus",
                () -> send("dualisProtection", !enabled));
        }
        String protectionMessage = model.optString("dualisProtectionMessage");
        if (!protectionMessage.isEmpty()) footer(protectionMessage);
        if (model.optBoolean("usageAvailable")) action(general, "Nutzungsstatistik", "", () -> send("usageSettings", null));

        LinearLayout notifications = group("Mitteilungen");
        toggle(notifications, "Tagesübersicht am Morgen", "morningEnabled");
        if (model.optBoolean("morningEnabled")) {
            action(notifications, "Uhrzeit", model.optString("morningTime"), this::pickTime);
        }
        toggle(notifications, "Live-Aktivität", "liveEnabled");
        toggle(notifications, "Vorlesungserinnerung", "reminderEnabled");
        if (model.optBoolean("reminderEnabled")) {
            action(notifications, "Minuten vorher", model.optString("reminderMinutes"), this::editReminder);
        }

        LinearLayout support = group("Unterstützen");
        action(support, "Vorteile ansehen", "", () -> send("supportDetails", null));
        action(support, "App unterstützen", "", () -> send("support", null));
        View restore = action(support, "Käufe wiederherstellen", "", () -> send("restore", null));
        restore.setEnabled(!model.optBoolean("restoreBusy"));
        restore.setAlpha(restore.isEnabled() ? 1f : 0.55f);
        if (!model.optString("restoreMessage").isEmpty()) {
            note(support, model.optString("restoreMessage"), "", false);
        }
        footer(model.optString("supportCopy"));

        JSONObject links = model.optJSONObject("links");
        if (links != null) {
            LinearLayout info = group("Über die App");
            link(info, "Feedback senden", links.optString("feedback"));
            link(info, "Projekt auf GitHub öffnen", links.optString("github"));
            link(info, "Datenschutz", links.optString("privacy"));
            link(info, "dhbw.app", links.optString("partner"));
        }
        post(() -> scrollTo(0, scroll));
    }

    private LinearLayout group(String title) {
        MaterialTextView heading = text(title, accent, com.google.android.material.R.style.TextAppearance_Material3_LabelLarge);
        heading.setPadding(dp(12), dp(content.getChildCount() == 0 ? 12 : 22), dp(12), dp(8));
        ViewCompat.setAccessibilityHeading(heading, true);
        content.addView(heading);
        MaterialCardView card = new MaterialCardView(getContext());
        card.setRadius(dp(24));
        card.setStrokeWidth(0);
        card.setCardElevation(0);
        card.setCardBackgroundColor(color(com.google.android.material.R.attr.colorSurfaceContainerLow));
        content.addView(card, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout rows = new LinearLayout(getContext());
        rows.setOrientation(LinearLayout.VERTICAL);
        rows.setPadding(0, dp(4), 0, dp(4));
        card.addView(rows);
        return rows;
    }

    private MaterialTextView text(String label, int color, int appearance) {
        MaterialTextView text = new MaterialTextView(getContext());
        text.setText(label);
        text.setTextAppearance(appearance);
        text.setTextColor(color);
        text.setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE);
        return text;
    }

    private void footer(String label) {
        MaterialTextView footer = text(label, secondary, com.google.android.material.R.style.TextAppearance_Material3_BodySmall);
        footer.setPadding(dp(12), dp(8), dp(12), 0);
        content.addView(footer);
    }

    private void note(LinearLayout group, String label, String value, boolean prominent) {
        group.addView(row(label, value, prominent ? ink : secondary, false));
    }

    private LinearLayout row(String label, String value, int textColor, boolean profile) {
        MaterialTextView title = text(label, textColor, com.google.android.material.R.style.TextAppearance_Material3_BodyLarge);
        MaterialTextView detail = value.isEmpty() ? null
                : text(value, secondary, com.google.android.material.R.style.TextAppearance_Material3_BodySmall);
        if (profile) {
            // Course codes stay in one line. The button announces the full name.
            title.setSingleLine(true);
            title.setEllipsize(TextUtils.TruncateAt.END);
        }
        LinearLayout row = new LinearLayout(getContext()) {
            @Override protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
                if (detail != null) {
                    float textWidth = Layout.getDesiredWidth(title.getText(), title.getPaint())
                            + Layout.getDesiredWidth(detail.getText(), detail.getPaint());
                    int available = MeasureSpec.getSize(widthMeasureSpec) - getPaddingStart() - getPaddingEnd();
                    boolean stacked = profile || textWidth + dp(12) > available;
                    int orientation = stacked ? VERTICAL : HORIZONTAL;
                    if (getOrientation() != orientation) {
                        setOrientation(orientation);
                        title.setLayoutParams(stacked
                                ? new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
                                : new LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f));
                        LayoutParams detailLayout = new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
                        if (stacked) detailLayout.topMargin = dp(3);
                        else detailLayout.setMarginStart(dp(12));
                        detail.setLayoutParams(detailLayout);
                    }
                }
                super.onMeasure(widthMeasureSpec, heightMeasureSpec);
            }
        };
        row.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        row.setMinimumHeight(dp(52));
        row.setPadding(dp(16), dp(9), dp(profile ? 8 : 16), dp(9));
        row.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (detail != null) {
            LinearLayout.LayoutParams layout = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            layout.setMarginStart(dp(12));
            row.addView(detail, layout);
        }
        return row;
    }

    private View action(LinearLayout group, String label, String value, Runnable run) {
        return action(group, label, value, false, run);
    }

    private View action(LinearLayout group, String label, String value, boolean profile, Runnable run) {
        LinearLayout row = row(label, value, ink, profile);
        row.setContentDescription(value.isEmpty() ? label : label + ", " + value);
        row.setFocusable(true);
        ViewCompat.setAccessibilityDelegate(row, BUTTON_ROLE);
        row.setForeground(new android.graphics.drawable.RippleDrawable(
                ColorStateList.valueOf(MaterialColors.layer(0, accent, 0.12f)), null,
                new android.graphics.drawable.ColorDrawable(android.graphics.Color.WHITE)
        ));
        row.setOnClickListener(ignored -> run.run());
        group.addView(row);
        return row;
    }

    private void profileRow(LinearLayout group, JSONObject profile) {
        String label = profile.optString("label");
        String id = profile.optString("id");
        boolean primary = profile.optBoolean("primary");
        boolean selected = profile.optBoolean("selected");
        String detail = primary ? "Hauptprofil" : "";
        if (selected) detail = primary ? "Hauptprofil · Ausgewählt" : "Ausgewählt";
        LinearLayout controls = new LinearLayout(getContext());
        controls.setGravity(Gravity.CENTER_VERTICAL);
        View selection = action(controls, label, detail, true, () -> send("viewProfile", id));
        selection.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        selection.setSelected(selected);
        if (!primary) {
            profileButton(controls, R.drawable.planner_star, label + " als Hauptprofil festlegen", () -> send("makePrimary", id));
            profileButton(controls, R.drawable.planner_trash, "Profil " + label + " löschen", () ->
                    new MaterialAlertDialogBuilder(getContext())
                            .setTitle("Profil löschen?")
                            .setMessage("„" + label + "“ aus deinen Kursprofilen entfernen?")
                            .setNegativeButton("Abbrechen", null)
                            .setPositiveButton("Löschen", (dialog, which) -> send("removeProfile", id))
                            .show());
        }
        LinearLayout course = new LinearLayout(getContext());
        course.setOrientation(LinearLayout.VERTICAL);
        course.addView(controls);
        View modules = action(course, "Module auswählen", "", () -> send("modules", id));
        modules.setContentDescription("Module auswählen für " + label);
        group.addView(course);
    }

    private void profileButton(LinearLayout row, int drawable, String label, Runnable action) {
        AppCompatImageButton button = new AppCompatImageButton(getContext());
        button.setContentDescription(label);
        TooltipCompat.setTooltipText(button, label);
        button.setImageResource(drawable);
        button.setImageTintList(ColorStateList.valueOf(secondary));
        android.util.TypedValue background = new android.util.TypedValue();
        if (getContext().getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, background, true)) {
            button.setBackgroundResource(background.resourceId);
        }
        button.setOnClickListener(ignored -> action.run());
        row.addView(button, new LinearLayout.LayoutParams(dp(48), dp(48)));
    }

    private void choice(LinearLayout group, String label, String action, String key, String optionsKey) {
        JSONArray options = model.optJSONArray(optionsKey);
        if (options == null || options.length() == 0) return;
        String[] values = new String[options.length()];
        String[] labels = new String[options.length()];
        String current = model.optString(key);
        int checked = -1;
        for (int i = 0; i < options.length(); i++) {
            JSONObject option = options.optJSONObject(i);
            if (option == null) continue;
            values[i] = option.optString("value");
            labels[i] = option.optString("label");
            if (current.equals(values[i])) checked = i;
        }
        int selected = checked;
        action(group, label, selected == -1 ? "" : labels[selected], () -> {
            AlertDialog dialog = new MaterialAlertDialogBuilder(getContext()).setTitle(label)
                    .setSingleChoiceItems(labels, selected, (picker, which) -> {
                        picker.dismiss();
                        send(action, values[which]);
                    })
                    .setNegativeButton("Abbrechen", null)
                    .create();
            dialog.setOnShowListener(ignored -> {
                dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(accent);
                if (selected <= 1) {
                    dialog.getListView().post(() -> dialog.getListView().setSelection(0));
                }
            });
            dialog.show();
        });
    }

    private void toggle(LinearLayout group, String label, String key) {
        MaterialSwitch toggle = new MaterialSwitch(getContext());
        toggle.setText(label);
        toggle.setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_BodyLarge);
        toggle.setTextColor(ink);
        toggle.setMinHeight(dp(54));
        toggle.setPadding(dp(16), dp(8), dp(16), dp(8));
        toggle.setChecked(model.optBoolean(key));
        toggle.setOnCheckedChangeListener((button, checked) -> send(key, checked));
        group.addView(toggle, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    }

    private void pickTime() {
        String[] parts = model.optString("morningTime", "07:00").split(":");
        int hour = 7;
        int minute = 0;
        try {
            if (parts.length == 2) {
                hour = Integer.parseInt(parts[0]);
                minute = Integer.parseInt(parts[1]);
            }
        } catch (NumberFormatException ignored) {}
        new TimePickerDialog(getContext(), (picker, h, m) ->
                send("morningTime", String.format(Locale.ROOT, "%02d:%02d", h, m)),
                hour, minute, DateFormat.is24HourFormat(getContext())).show();
    }

    private void editReminder() {
        edit("Minuten vorher", model.optString("reminderMinutes"), InputType.TYPE_CLASS_NUMBER,
                value -> send("reminderMinutes", value), false);
    }

    private void editRapla() {
        edit("Rapla-Link", model.optString("raplaLink"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI,
                value -> {
                    pendingRapla = value.trim();
                    if (pendingRapla.equals(model.optString("raplaLink"))) raplaDialog.dismiss();
                    else send("raplaLink", value);
                }, true);
    }

    private void edit(String title, String value, int inputType, Consumer<String> submit, boolean validateRapla) {
        TextInputLayout field = new TextInputLayout(getContext());
        field.setHint(title);
        TextInputEditText input = new TextInputEditText(field.getContext());
        input.setInputType(inputType);
        input.setSingleLine();
        input.setText(value);
        field.addView(input);
        LinearLayout container = new LinearLayout(getContext());
        container.setPadding(dp(24), dp(12), dp(24), 0);
        container.addView(field, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        AlertDialog dialog = new MaterialAlertDialogBuilder(getContext()).setTitle(title)
                .setView(container)
                .setNegativeButton("Abbrechen", null)
                .setPositiveButton("Übernehmen", null)
                .create();
        if (validateRapla) {
            raplaDialog = dialog;
            raplaInput = field;
            if (model.optBoolean("raplaError")) field.setError("Link ungültig — „user“/„file“ oder „key“/„salt“ fehlen.");
            dialog.setOnDismissListener(ignored -> {
                raplaDialog = null;
                raplaInput = null;
                pendingRapla = null;
            });
        }
        dialog.setOnShowListener(ignored -> {
            dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(accent);
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(accent);
            input.requestFocus();
            input.setSelection(input.length());
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
                submit.accept(input.getText() == null ? "" : input.getText().toString());
                if (!validateRapla) dialog.dismiss();
            });
        });
        dialog.show();
    }

    private void link(LinearLayout group, String title, String url) {
        if (url.isEmpty()) return;
        action(group, title, "", () -> {
            try {
                getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (ActivityNotFoundException missing) {
                Toast.makeText(getContext(), "Kein Programm zum Öffnen verfügbar.", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void send(String action, Object value) {
        emit.accept(action, value);
    }

    private int color(int attribute) {
        return MaterialColors.getColor(getContext(), attribute, 0);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
