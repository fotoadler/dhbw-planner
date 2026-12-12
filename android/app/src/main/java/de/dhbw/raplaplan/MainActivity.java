package de.dhbw.raplaplan;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import androidx.coordinatorlayout.widget.CoordinatorLayout;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.util.Locale;
import java.util.function.BiConsumer;
import org.json.JSONObject;

import de.dhbw.capacitor.embeddedmail.EmbeddedMailAppearance;

public class MainActivity extends BridgeActivity implements EmbeddedMailAppearance {
    /**
     * Die Webseite lädt asynchron. Ein einmaliger Push der Insets ginge verloren,
     * wenn er ankommt, bevor die App gerendert hat — deshalb wird der Wert nach
     * jeder Änderung mehrfach nachgereicht. publishSafeAreaInsets() ist idempotent.
     */
    private static final long[] PUBLISH_DELAYS_MS = { 400, 1200, 2500 };

    private final Runnable publishInsets = this::publishSafeAreaInsets;
    private PlannerChrome plannerChrome;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SupporterIconPlugin.class);
        registerPlugin(ScheduleWidgetsPlugin.class);
        registerPlugin(NativePlannerUIPlugin.class);
        registerPlugin(DualisDocumentPreviewPlugin.class);
        registerPlugin(FeedAccountPlugin.class);
        super.onCreate(savedInstanceState);
        configureEdgeToEdge();
        syncSystemBars(getResources().getConfiguration());
        WebView content = webView();
        usePlannerTextSizing(content);
        if (content != null && content.getParent() instanceof CoordinatorLayout) {
            plannerChrome = new PlannerChrome(this, content);
        }
        observeSafeAreaInsets();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        usePlannerTextSizing(webView());
        syncSystemBars(newConfig);
        if (plannerChrome != null) plannerChrome.refreshConfiguration();
        scheduleSafeAreaPublish();
    }

    @Override
    public void onResume() {
        super.onResume();
        scheduleSafeAreaPublish();
    }

    private void configureEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attributes = getWindow().getAttributes();
            attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attributes);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }
    }

    private void syncSystemBars(Configuration configuration) {
        boolean dark = (configuration.uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        setPlannerSystemBars(dark);
    }

    void setPlannerSystemBars(boolean dark) {
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
                getWindow(),
                getWindow().getDecorView()
        );
        controller.setAppearanceLightStatusBars(!dark);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            controller.setAppearanceLightNavigationBars(!dark);
        }
    }

    @Override
    public void onEmbeddedMailBackgroundChanged(Integer color) {
        if (plannerChrome != null) plannerChrome.setMailPageColor(color);
    }

    @Override
    public void onEmbeddedMailEdgeChanged(boolean enabled) {
        if (plannerChrome != null) plannerChrome.setMailEdge(enabled);
    }

    @Override
    public int getEmbeddedMailBottomOverlayPx() {
        return plannerChrome == null ? 0 : plannerChrome.getMailBottomOverlayPx();
    }

    boolean renderPlannerUI(JSONObject model, BiConsumer<String, Object> action) {
        if (plannerChrome == null) return false;
        plannerChrome.render(model, action);
        return true;
    }

    /**
     * Android-WebViews melden über CSS-env(safe-area-inset-*) nur Display-Cutouts,
     * nicht Status- und Navigationsleiste. Die Leisten überdecken dadurch Kopfzeile
     * und Tab-Beschriftungen. Die tatsächlichen Insets werden deshalb nativ gelesen
     * und als --inset-top/--inset-bottom in die Seite geschrieben; das CSS nimmt
     * jeweils den größeren Wert aus env() und Variable, sodass iOS unverändert bleibt.
     */
    private void observeSafeAreaInsets() {
        WebView webView = webView();
        if (webView == null) return;

        ViewCompat.setOnApplyWindowInsetsListener(webView, (view, insets) -> {
            scheduleSafeAreaPublish();
            return insets;
        });
        webView.addOnLayoutChangeListener(
                (view, l, t, r, b, ol, ot, or, ob) -> scheduleSafeAreaPublish()
        );
        scheduleSafeAreaPublish();
    }

    private void scheduleSafeAreaPublish() {
        WebView webView = webView();
        if (webView == null) return;

        webView.removeCallbacks(publishInsets);
        webView.post(publishInsets);
        for (long delay : PUBLISH_DELAYS_MS) {
            webView.postDelayed(publishInsets, delay);
        }
    }

    private void publishSafeAreaInsets() {
        WebView webView = webView();
        if (webView == null || webView.getHeight() == 0) return;

        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(webView);
        if (insets == null) return;

        Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
        );

        // Die native Navigation reserviert bereits Platz für die Systemleisten.
        // Übergeben wird nur der Anteil, der die WebView tatsächlich überdeckt.
        int[] position = new int[2];
        webView.getLocationInWindow(position);
        int gapBelow = Math.max(0, webView.getRootView().getHeight() - (position[1] + webView.getHeight()));
        float top = Math.max(0, bars.top - position[1]);
        float bottom = Math.max(0, bars.bottom - gapBelow);
        int gapRight = webView.getRootView().getWidth() - position[0] - webView.getWidth();
        float left = Math.max(0, bars.left - position[0]);
        float right = Math.max(0, bars.right - gapRight);

        float density = getResources().getDisplayMetrics().density;
        String script = String.format(
                Locale.US,
                "(() => { const root = document.documentElement;"
                        + "root.dataset.plannerAndroidFullscreen = '';"
                        + "const top = '%.2fpx', bottom = '%.2fpx';"
                        + "root.style.setProperty('--inset-top',top);"
                        + "root.style.setProperty('--inset-bottom',bottom);"
                        + "root.style.setProperty('--planner-system-top',top);"
                        + "root.style.setProperty('--planner-system-bottom',bottom);"
                        + "root.style.setProperty('--planner-system-left','%.2fpx');"
                        + "root.style.setProperty('--planner-system-right','%.2fpx'); })();",
                top / density,
                bottom / density,
                left / density,
                right / density
        );
        webView.evaluateJavascript(script, null);
    }

    private void usePlannerTextSizing(WebView webView) {
        // The Planner applies the selected text size in its stylesheet.
        if (webView != null) webView.getSettings().setTextZoom(100);
    }

    private WebView webView() {
        return getBridge() == null ? null : getBridge().getWebView();
    }
}
