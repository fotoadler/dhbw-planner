package de.dhbw.capacitor.embeddedmail;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.RadioButton;
import android.widget.RadioGroup;

import androidx.coordinatorlayout.widget.CoordinatorLayout;
import androidx.core.graphics.ColorUtils;
import androidx.core.view.ViewCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

@CapacitorPlugin(name = "EmbeddedMail")
public class EmbeddedMailPlugin extends Plugin {
    private final Set<String> navigationHosts = new HashSet<>();
    private static final int DEFAULT_BOTTOM_INSET_DP = 58;

    /**
     * Sicherheitsnetz: Bleibt das erste Zeichnen aus — etwa weil die Anmeldeseite
     * hängt — wird die WebView trotzdem eingeblendet. Sonst bliebe der Ladehinweis
     * der App stehen, obwohl die Seite vielleicht längst eine Meldung anzeigt.
     */
    private static final long REVEAL_TIMEOUT_MS = 8000;

    // Composite the document and body colors over the WebView's white backing.
    private static final String PAGE_BACKGROUND = "(() => {"
        + "const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;"
        + "const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1, 1);"
        + "for (const element of [document.documentElement, document.body]) {"
        + "  if (!element) continue;"
        + "  ctx.fillStyle = getComputedStyle(element).backgroundColor; ctx.fillRect(0, 0, 1, 1);"
        + "}"
        + "const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;"
        + "return r * 65536 + g * 256 + b;"
        + "})()";

    private static final int DARK_BACKGROUND = 0xff131313;
    private static final Set<String> OWA_ORIGINS = new HashSet<>(Arrays.asList(
        "https://webmail1.dhbw-ravensburg.de", "https://webmail.dhbw-ravensburg.de"
    ));
    private static final String[] NAVIGATION_DESTINATIONS = {"inbox", "calendar", "people"};
    private static final String[] NAVIGATION_LABELS = {"Postfach", "Kalender", "Kontakte"};
    private static final int NAVIGATION_HEIGHT_DP = 54;
    private RadioGroup navigation;
    private String navigationDestination;
    private boolean edgeContent;
    private int lastBottomOverlay = -1;
    private String darkOwaScript;
    private WebView mailWebView;
    private boolean dark;
    private boolean extendsBackground;
    private boolean presentationActive;
    private boolean pageReady;
    private boolean resetHistory;
    private float presentationFraction = 1;
    private int appearanceRequest;
    private int bottomInsetDp = DEFAULT_BOTTOM_INSET_DP;

    private final Runnable revealTimeout = this::revealWebView;

    private final View.OnLayoutChangeListener hostLayoutListener = (
        view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom
    ) -> {
        if (view instanceof ViewGroup) {
            positionWebView((ViewGroup) view);
            applyPresentation();
        }
    };

    @PluginMethod
    public void open(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("Missing mail URL");
            return;
        }

        Double requestedInset = call.getDouble("bottomInset");
        if (requestedInset != null && requestedInset >= 0) {
            bottomInsetDp = requestedInset.intValue();
        }

        getActivity().runOnUiThread(() -> {
            ViewGroup host = hostView();
            if (host == null) {
                call.reject("Unable to attach embedded mail view");
                return;
            }

            extendsBackground = Boolean.TRUE.equals(call.getBoolean("extendsBackground", false));
            appearanceRequest++;
            publishBackground(null);

            boolean requestedDark = Boolean.TRUE.equals(call.getBoolean("dark", false));
            if (mailWebView != null && dark != requestedDark) {
                if (mailWebView.getParent() instanceof ViewGroup parent) parent.removeView(mailWebView);
                mailWebView.removeCallbacks(revealTimeout);
                mailWebView.destroy();
                mailWebView = null;
            }
            navigationHosts.clear();
            navigationHosts.add(Uri.parse(rawUrl).getHost());
            var hosts = call.getArray("navigationHosts");
            if (hosts != null) {
                for (int i = 0; i < hosts.length(); i++) navigationHosts.add(hosts.optString(i));
            }
            dark = requestedDark;
            navigationDestination = null;
            setEdgeContent(false);
            lastBottomOverlay = -1;
            if (mailWebView == null) mailWebView = createWebView();
            if (navigation != null && navigation.getParent() instanceof ViewGroup parent) parent.removeView(navigation);
            navigation = isRavensburgOwa(rawUrl) ? createNavigation() : null;

            if (mailWebView.getParent() != host) {
                if (mailWebView.getParent() instanceof ViewGroup) {
                    ((ViewGroup) mailWebView.getParent()).removeView(mailWebView);
                }
                host.addView(mailWebView, new CoordinatorLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
                ));
            }

            if (navigation != null) host.addView(navigation, navigationLayout(0));

            // Rotation, Split-Screen oder eine eingeblendete Tastatur ändern die
            // Insets, ohne die WebView neu zu öffnen. positionWebView() bricht bei
            // unveränderten Rändern ab und löst deshalb keine Layout-Schleife aus.
            host.removeOnLayoutChangeListener(hostLayoutListener);
            host.addOnLayoutChangeListener(hostLayoutListener);

            positionWebView(host);
            mailWebView.bringToFront();
            if (navigation != null) navigation.bringToFront();

            // Bis zum ersten Zeichnen bliebe die WebView weiß und würde den
            // Ladehinweis der App verdecken — sie bleibt deshalb unsichtbar.
            hideWebView();
            updateAlgorithmicDarkening(mailWebView, rawUrl);
            // A reused view may still have history from another profile.
            resetHistory = true;
            mailWebView.loadUrl(rawUrl);
            call.resolve();
        });
    }

    @PluginMethod
    public void move(PluginCall call) {
        Double fraction = call.getDouble("fraction");
        boolean active = Boolean.TRUE.equals(call.getBoolean("active", false));
        getActivity().runOnUiThread(() -> {
            if (presentationActive != active) {
                if (!active) {
                    dismissKeyboard();
                    appearanceRequest++;
                    publishBackground(null);
                }
            }
            boolean becameActive = active && !presentationActive;
            presentationFraction = fraction != null && Double.isFinite(fraction)
                ? (float) Math.max(0, Math.min(1, fraction)) : 1;
            presentationActive = active;
            applyPresentation();
            if (becameActive && mailWebView != null && pageReady) readPageBackground(mailWebView, mailWebView.getUrl());
            call.resolve();
        });
    }

    @PluginMethod
    public void goBack(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            boolean handled = false;
            if (presentationActive && pageReady && !resetHistory && mailWebView != null && mailWebView.isShown()) {
                var history = mailWebView.copyBackForwardList();
                int index = history.getCurrentIndex();
                if (index > 0 && MailHistory.canReturn(history.getCurrentItem().getUrl(),
                        history.getItemAtIndex(index - 1).getUrl(), navigationHosts)) {
                    mailWebView.goBack();
                    handled = true;
                }
            }
            JSObject result = new JSObject();
            result.put("handled", handled);
            call.resolve(result);
        });
    }

    private void dismissKeyboard() {
        if (mailWebView != null && mailWebView.hasFocus()) {
            var controller = ViewCompat.getWindowInsetsController(mailWebView);
            if (controller != null) controller.hide(WindowInsetsCompat.Type.ime());
            mailWebView.clearFocus();
        }
    }

    @PluginMethod
    public void close(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            appearanceRequest++;
            extendsBackground = false;
            pageReady = false;
            publishBackground(null);
            if (mailWebView != null) {
                mailWebView.removeCallbacks(revealTimeout);
                if (mailWebView.getParent() instanceof ViewGroup) {
                    ViewGroup host = (ViewGroup) mailWebView.getParent();
                    host.removeOnLayoutChangeListener(hostLayoutListener);
                    dismissKeyboard();
                    host.removeView(mailWebView);
                }
            }
            if (navigation != null && navigation.getParent() instanceof ViewGroup parent) parent.removeView(navigation);
            navigation = null;
            navigationDestination = null;
            setEdgeContent(false);
            lastBottomOverlay = -1;
            // WebView schreibt Cookies asynchron. Android dokumentiert flush()
            // als explizite Sicherung in den persistenten Cookie-Speicher.
            flushCookies();
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        flushCookies();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        flushCookies();
        if (mailWebView != null) {
            mailWebView.removeCallbacks(revealTimeout);
            if (mailWebView.getParent() instanceof ViewGroup) {
                ((ViewGroup) mailWebView.getParent()).removeOnLayoutChangeListener(hostLayoutListener);
            }
            mailWebView.stopLoading();
            mailWebView.destroy();
            mailWebView = null;
        }
        super.handleOnDestroy();
    }

    private void flushCookies() {
        CookieManager.getInstance().flush();
    }

    private void hideWebView() {
        if (mailWebView == null) return;
        pageReady = false;
        applyPresentation();
        mailWebView.removeCallbacks(revealTimeout);
        mailWebView.postDelayed(revealTimeout, REVEAL_TIMEOUT_MS);
    }

    private void revealWebView() {
        if (mailWebView == null || mailWebView.getParent() == null) return;
        mailWebView.removeCallbacks(revealTimeout);
        pageReady = true;
        applyPresentation();
    }

    private void applyPresentation() {
        if (mailWebView == null || !(mailWebView.getParent() instanceof ViewGroup)) return;
        ViewGroup host = (ViewGroup) mailWebView.getParent();
        mailWebView.setTranslationX(presentationFraction * host.getWidth());
        mailWebView.setVisibility(pageReady && (presentationActive || presentationFraction < 1) ? View.VISIBLE : View.INVISIBLE);
        mailWebView.setImportantForAccessibility(presentationActive
            ? View.IMPORTANT_FOR_ACCESSIBILITY_AUTO : View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        if (navigation != null) {
            boolean visible = mailWebView.getVisibility() == View.VISIBLE && navigationDestination != null;
            navigation.setTranslationX(mailWebView.getTranslationX());
            navigation.setVisibility(visible ? View.VISIBLE : View.INVISIBLE);
            navigation.setImportantForAccessibility(presentationActive
                ? View.IMPORTANT_FOR_ACCESSIBILITY_AUTO : View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            for (int i = 0; i < navigation.getChildCount(); i++) navigation.getChildAt(i).setEnabled(presentationActive);
        }
    }

    private RadioGroup createNavigation() {
        RadioGroup group = new RadioGroup(getContext());
        group.setOrientation(RadioGroup.HORIZONTAL);
        group.setGravity(Gravity.CENTER_VERTICAL);
        group.setPadding(dpToPx(16), dpToPx(7), dpToPx(16), dpToPx(7));
        group.setBackgroundColor(dark ? DARK_BACKGROUND : Color.WHITE);
        group.setVisibility(View.INVISIBLE);
        for (int i = 0; i < NAVIGATION_DESTINATIONS.length; i++) {
            String destination = NAVIGATION_DESTINATIONS[i];
            RadioButton button = new RadioButton(getContext());
            button.setId(View.generateViewId());
            button.setText(NAVIGATION_LABELS[i]);
            button.setSingleLine(true);
            button.setTextSize(14);
            button.setButtonDrawable(null);
            button.setGravity(Gravity.CENTER);
            button.setPadding(0, 0, 0, 0);
            group.addView(button, new RadioGroup.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1));
            button.setOnClickListener(ignored -> {
                if (presentationActive && navigationDestination != null && mailWebView != null
                    && isRavensburgOwa(mailWebView.getUrl())) {
                    mailWebView.evaluateJavascript("window.dhbwOwaNavigation?.select('" + destination + "')", null);
                }
            });
        }
        return group;
    }

    private void setNavigation(String destination, boolean edge) {
        boolean fillsViewport = destination != null && edge && extendsBackground && bottomInsetDp == 0;
        if (navigation == null || (Objects.equals(navigationDestination, destination) && edgeContent == fillsViewport)) return;
        navigationDestination = destination;
        setEdgeContent(fillsViewport);
        if (destination == null) lastBottomOverlay = -1;
        for (int i = 0; i < NAVIGATION_DESTINATIONS.length; i++) {
            RadioButton button = (RadioButton) navigation.getChildAt(i);
            boolean selected = NAVIGATION_DESTINATIONS[i].equals(destination);
            button.setChecked(selected);
            button.setTextColor(dark ? 0xfff1f3f7 : 0xff182431);
            GradientDrawable background = new GradientDrawable();
            background.setCornerRadius(dpToPx(11));
            background.setColor(selected ? (dark ? 0xff36465a : 0xffdbe7f6) : (dark ? 0xff202a37 : 0xffedf1f6));
            button.setBackground(background);
        }
        if (mailWebView.getParent() instanceof ViewGroup host) positionWebView(host);
        applyPresentation();
    }

    private void setEdgeContent(boolean enabled) {
        if (edgeContent == enabled) return;
        edgeContent = enabled;
        if (getActivity() instanceof EmbeddedMailAppearance appearance) appearance.onEmbeddedMailEdgeChanged(enabled);
    }

    private void publishBottomOverlay() {
        if (navigationDestination == null) return;
        int pixels = edgeContent && getActivity() instanceof EmbeddedMailAppearance appearance
            ? appearance.getEmbeddedMailBottomOverlayPx() : 0;
        int overlay = Math.round(pixels / getContext().getResources().getDisplayMetrics().density);
        if (overlay == lastBottomOverlay) return;
        lastBottomOverlay = overlay;
        mailWebView.evaluateJavascript("window.dhbwOwaNavigation?.setBottomOverlay(" + overlay + ")", null);
    }

    private void readPageBackground(WebView view, String url) {
        if (!presentationActive || !extendsBackground || view.getParent() == null || url == null || !url.equals(view.getUrl())) return;
        int request = ++appearanceRequest;
        if (darkOwaScript != null && isRavensburgOwa(url)) {
            publishBackground(DARK_BACKGROUND);
            return;
        }
        view.evaluateJavascript(PAGE_BACKGROUND, value -> {
            if (request != appearanceRequest || !url.equals(view.getUrl()) || "null".equals(value)) return;
            try {
                int color = 0xff000000 | Integer.parseInt(value);
                // Content darkening is applied after CSS color values are calculated.
                publishBackground(dark && ColorUtils.calculateLuminance(color) > 0.179 ? DARK_BACKGROUND : color);
            } catch (NumberFormatException ignored) {
                // The page may have navigated before JavaScript ran.
            }
        });
    }

    private static boolean isRavensburgOwa(String url) {
        if (url == null) return false;
        Uri page = Uri.parse(url);
        return (page.getPort() == -1 || page.getPort() == 443)
            && OWA_ORIGINS.contains(page.getScheme() + "://" + page.getHost());
    }

    private void finishPage(WebView view, String url) {
        if (view != mailWebView || !Objects.equals(url, view.getUrl())) return;
        if (resetHistory) {
            view.clearHistory();
            resetHistory = false;
        }
        if (darkOwaScript != null && isRavensburgOwa(url)
            && !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            view.evaluateJavascript(darkOwaScript, ignored -> {
                if (view != mailWebView || !url.equals(view.getUrl())) return;
                readPageBackground(view, url);
                revealWebView();
            });
            return;
        }
        readPageBackground(view, url);
        revealWebView();
    }

    private String loadScript(String name) {
        try (var stream = getContext().getAssets().open(name);
             var reader = new InputStreamReader(stream, StandardCharsets.UTF_8)) {
            var source = new StringBuilder();
            char[] buffer = new char[2048];
            int count;
            while ((count = reader.read(buffer)) != -1) source.append(buffer, 0, count);
            return source.toString();
        } catch (IOException error) {
            android.util.Log.e("EmbeddedMail", "Cannot load embedded Outlook resource: " + name, error);
            return null;
        }
    }

    private void updateAlgorithmicDarkening(WebView view, String url) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            boolean ownDarkening = darkOwaScript != null && isRavensburgOwa(url);
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(view.getSettings(), dark && !ownDarkening);
        }
    }

    private void publishBackground(Integer color) {
        if (getActivity() instanceof EmbeddedMailAppearance) {
            ((EmbeddedMailAppearance) getActivity()).onEmbeddedMailBackgroundChanged(color);
        }
    }

    private boolean openExternalLink(Uri url) {
        String scheme = url.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return false;
        String host = url.getHost();
        if (host == null) return true;
        if ("https".equalsIgnoreCase(scheme) && (url.getPort() == -1 || url.getPort() == 443)
            && navigationHosts.contains(host.toLowerCase(Locale.ROOT))) return false;

        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException | SecurityException ignored) {
            // Keep the message open even if this device has no available browser.
        }
        return true;
    }

    private WebView createWebView() {
        int theme = dark ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar;
        WebView view = new WebView(new ContextThemeWrapper(getContext(), theme)) {
            @Override
            public boolean dispatchTouchEvent(android.view.MotionEvent event) {
                return presentationActive && super.dispatchTouchEvent(event);
            }
        };
        view.setBackgroundColor(dark ? DARK_BACKGROUND : Color.WHITE);
        view.setVisibility(View.INVISIBLE);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                // With multiple windows disabled, target=_blank also navigates the main frame.
                return request.isForMainFrame() && openExternalLink(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, String url) {
                return openExternalLink(Uri.parse(url));
            }

            @Override
            public void onPageStarted(WebView webView, String url, android.graphics.Bitmap favicon) {
                if (webView == mailWebView) setNavigation(null, false);
                updateAlgorithmicDarkening(webView, url);
            }

            // Bewusst onPageFinished statt onPageCommitVisible: Letzteres meldet
            // schon den ersten Frame, und der ist bei den Webmail-Anmeldeseiten
            // noch leer — die WebView wurde dadurch weiß sichtbar, also genau der
            // Zustand, den der Ladehinweis ersetzen soll. Der Fehlerfall und die
            // Zeitgrenze sind Rückfallebenen, damit nichts unsichtbar hängt.
            @Override
            public void onPageFinished(WebView webView, String url) {
                finishPage(webView, url);
            }

            @Override
            public void onReceivedError(
                WebView webView,
                WebResourceRequest request,
                WebResourceError error
            ) {
                if (request.isForMainFrame()) revealWebView();
            }
        });
        view.setWebChromeClient(new WebChromeClient());

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        darkOwaScript = dark ? loadScript("owa-dark.js") : null;
        if (darkOwaScript != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(view, darkOwaScript, OWA_ORIGINS);
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
            && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            String navigationScript = loadScript("owa-navigation.js");
            if (navigationScript != null) {
                WebViewCompat.addWebMessageListener(view, "PlannerOwaNavigation", OWA_ORIGINS,
                    (source, message, origin, mainFrame, reply) -> {
                        if (source != mailWebView || !mainFrame || !isRavensburgOwa(origin.toString())
                            || !isRavensburgOwa(source.getUrl())) return;
                        String destination = message.getData();
                        boolean edge = destination != null && destination.endsWith(":edge");
                        String area = edge ? destination.substring(0, destination.length() - 5) : destination;
                        setNavigation(Arrays.asList(NAVIGATION_DESTINATIONS).contains(area) ? area : null, edge);
                    });
                WebViewCompat.addDocumentStartJavaScript(view, navigationScript, OWA_ORIGINS);
            }
        }
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        // Wie ein mobiler Browser den Viewport der Mailseite berücksichtigen.
        // Ohne Viewport-Angabe werden ältere OWA-Seiten auf die View-Breite
        // eingepasst, statt mit ihrem Desktop-Layout seitlich überzulaufen.
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        // OWA stuft den WebView-UA (Version/4.0; wv) als Desktop-Browser ein.
        // Die aktuelle Chromium-Version behalten, aber die mobile Browseransicht
        // anfordern – auch auf Tablets. Keine feste/veraltete Chrome-Version.
        String userAgent = settings.getUserAgentString()
            .replace("; wv", "")
            .replace("Version/4.0 ", "");
        if (!userAgent.contains("Mobile")) {
            userAgent = userAgent.replace("Safari/", "Mobile Safari/");
        }
        settings.setUserAgentString(userAgent);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(view, true);
        return view;
    }

    private ViewGroup hostView() {
        if (getBridge() == null || getBridge().getWebView() == null) return null;
        if (getBridge().getWebView().getParent() instanceof ViewGroup) {
            return (ViewGroup) getBridge().getWebView().getParent();
        }
        return null;
    }

    private void positionWebView(ViewGroup host) {
        if (mailWebView == null) return;

        int statusInset = 0;
        int navigationInset = 0;
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(host);
        if (insets != null) {
            statusInset = insets.getInsets(
                WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout()
            ).top;
            navigationInset = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom;
        }

        // Die Mail-WebView liegt als native View über der Capacitor-WebView und
        // erbt deshalb nicht deren CSS-safe-area-insets.
        //
        // getRootWindowInsets() meldet die Insets des Fensters unabhängig davon, ob
        // die native App-Navigation sie bereits verrechnet hat. Deshalb wird nur
        // der Anteil ergänzt, der den Host tatsächlich noch überdeckt.
        int[] hostPosition = new int[2];
        host.getLocationInWindow(hostPosition);
        int gapAboveHost = hostPosition[1];
        int gapBelowHost = Math.max(0, host.getRootView().getHeight() - (hostPosition[1] + host.getHeight()));

        int topMargin = Math.max(0, statusInset - gapAboveHost);
        if (navigation != null) {
            if (navigation.getLayoutParams() instanceof CoordinatorLayout.LayoutParams params && params.topMargin != topMargin) {
                navigation.setLayoutParams(navigationLayout(topMargin));
            }
            if (navigationDestination != null) topMargin += dpToPx(NAVIGATION_HEIGHT_DP);
        }
        int bottomMargin = edgeContent ? 0 : dpToPx(bottomInsetDp) + Math.max(0, navigationInset - gapBelowHost);
        publishBottomOverlay();

        ViewGroup.LayoutParams current = mailWebView.getLayoutParams();
        if (current instanceof CoordinatorLayout.LayoutParams) {
            CoordinatorLayout.LayoutParams existing = (CoordinatorLayout.LayoutParams) current;
            if (existing.topMargin == topMargin && existing.bottomMargin == bottomMargin) return;
        }

        CoordinatorLayout.LayoutParams params = new CoordinatorLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        );
        params.topMargin = topMargin;
        params.bottomMargin = bottomMargin;
        mailWebView.setLayoutParams(params);
    }

    private CoordinatorLayout.LayoutParams navigationLayout(int topMargin) {
        CoordinatorLayout.LayoutParams params = new CoordinatorLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dpToPx(NAVIGATION_HEIGHT_DP)
        );
        params.gravity = Gravity.TOP;
        params.topMargin = topMargin;
        return params;
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getContext().getResources().getDisplayMetrics().density);
    }
}
