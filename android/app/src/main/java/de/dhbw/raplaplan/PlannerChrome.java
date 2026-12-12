package de.dhbw.raplaplan;

import android.content.Context;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.Drawable;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.SubMenu;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.LinearLayout;

import androidx.appcompat.content.res.AppCompatResources;
import androidx.coordinatorlayout.widget.CoordinatorLayout;
import androidx.core.graphics.ColorUtils;
import androidx.core.graphics.Insets;
import androidx.core.view.MenuItemCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.android.material.color.MaterialColors;
import com.google.android.material.navigation.NavigationBarView;
import com.google.android.material.navigationrail.NavigationRailView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Objects;
import java.util.function.BiConsumer;

final class PlannerChrome {
    private static final int RAIL_MIN_WIDTH_DP = 600;
    private static final int RAIL_MIN_HEIGHT_DP = 480;
    private static final int CALENDAR = 1;
    private static final int DUALIS = 2;
    private static final int MAIL = 3;
    private static final int FEED = 4;

    private final MainActivity activity;
    private final CoordinatorLayout body;
    private final WebView webView;
    private final LinearLayout root;
    private final LinearLayout workspace;
    private final Paint navigationInsetPaint = new Paint();
    private MaterialToolbar toolbar;
    private NavigationBarView tabs;
    private boolean wideNavigation;
    private View tabDivider;
    private PlannerSettingsView settings;
    private Context themed;
    private int colorOnSurface;
    private int toolbarInk;
    private Integer mailPageColor;
    private boolean mailSelected;
    private boolean mailEdge;
    private int mailNavigationInset;
    private boolean feedSelected;
    private boolean plannerSelected;
    private boolean feedAccountOpen;
    private String tabInsetsSnapshot;
    private boolean tabsVisible;
    private boolean reserveRailSpace;
    private int colorSurface;
    private boolean dark;
    private float chromeFontScale;
    private boolean active;
    private boolean blocked;
    private String lastHeader;
    private JSONObject model;
    private BiConsumer<String, Object> action;

    PlannerChrome(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        body = (CoordinatorLayout) webView.getParent();
        ViewGroup content = (ViewGroup) body.getParent();
        ViewGroup.LayoutParams frame = body.getLayoutParams();
        content.removeView(body);
        root = new LinearLayout(activity) {
            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                if (getPaddingBottom() > 0) {
                    canvas.drawRect(0, getHeight() - getPaddingBottom(), getWidth(), getHeight(), navigationInsetPaint);
                }
            }
        };
        root.setWillNotDraw(false);
        root.setOrientation(LinearLayout.HORIZONTAL);
        workspace = new LinearLayout(activity);
        workspace.setOrientation(LinearLayout.VERTICAL);
        workspace.addView(body, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(workspace, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        content.addView(root, frame);

        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            applyInsets(insets);
            return insets;
        });
        root.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(view);
            if (insets != null) applyInsets(insets);
            if (model != null && wideNavigation != usesNavigationRail()) {
                view.post(() -> {
                    if (wideNavigation != usesNavigationRail()) render();
                });
            }
        });
    }

    void render(JSONObject model, BiConsumer<String, Object> action) {
        this.model = model;
        this.action = action;
        tabInsetsSnapshot = null;
        render();
    }

    void refreshConfiguration() {
        if (model != null) render();
    }

    void setMailPageColor(Integer color) {
        if (Objects.equals(mailPageColor, color)) return;
        mailPageColor = color;
        if (mailSelected) render();
    }

    void setMailEdge(boolean enabled) {
        if (mailEdge == enabled) return;
        mailEdge = enabled;
        if (mailSelected) render();
    }

    int getMailBottomOverlayPx() {
        if (!overlaysMail() || tabs.getVisibility() != View.VISIBLE) return 0;
        int measured = tabs.getMeasuredHeight();
        return mailNavigationInset + (measured > 0 ? measured : dp(58));
    }

    private boolean overlaysMail() {
        return mailSelected && mailEdge && !wideNavigation;
    }

    private boolean overlaysBottomNavigation() {
        return !wideNavigation && (plannerSelected || feedSelected || overlaysMail());
    }

    private void render() {
        int nightMode = activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        String theme = model.optString("theme");
        boolean useDark = "dark".equals(theme) || ("auto".equals(theme) && nightMode == Configuration.UI_MODE_NIGHT_YES);
        boolean useRail = usesNavigationRail();
        float fontScale = (float) model.optDouble("textScale", 1);
        boolean rebuildChrome = toolbar == null || useDark != dark || fontScale != chromeFontScale;
        if (rebuildChrome) buildChrome(useDark, fontScale);
        if (rebuildChrome || wideNavigation != useRail) buildNavigation(useRail);

        JSONObject header = model.optJSONObject("header");
        JSONObject tabModel = model.optJSONObject("tabs");
        JSONObject settingsModel = model.optJSONObject("settings");
        boolean hasTabs = tabModel != null && tabModel.optBoolean("visible");
        active = header != null || hasTabs;
        blocked = tabModel != null && tabModel.optBoolean("blocked");
        String selected = tabModel == null || tabModel.isNull("selected") ? "" : tabModel.optString("selected");
        tabsVisible = hasTabs && !selected.isEmpty() && !blocked;
        reserveRailSpace = wideNavigation && hasTabs && !selected.isEmpty() && blocked;
        mailSelected = tabsVisible && "mail".equals(selected);
        plannerSelected = hasTabs && ("calendar".equals(selected) || "dualis".equals(selected));
        feedSelected = hasTabs && "feed".equals(selected);
        feedAccountOpen = tabsVisible && feedSelected && tabModel.optBoolean("feedAccountOpen");
        positionTabs();
        boolean mensaBackground = tabsVisible && "calendar".equals(selected) && tabModel.optBoolean("mensaBackground");
        renderSurfaces(mensaBackground);
        toolbar.setVisibility(header == null ? View.GONE : View.VISIBLE);
        toolbar.setAlpha(blocked || feedAccountOpen ? 0.62f : 1f);
        toolbar.setImportantForAccessibility(blocked || feedAccountOpen ? View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                : View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        if (header != null) renderHeader(header);

        if (hasTabs) renderTabs(tabModel, selected);

        settings.setVisibility(settingsModel == null ? View.GONE : View.VISIBLE);
        if (settingsModel != null) {
            settings.update(settingsModel);
            settings.bringToFront();
        }
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(root);
        if (insets != null) applyInsets(insets);
        else updateTabVisibility(false);
    }

    private void renderSurfaces(boolean mensaBackground) {
        Integer page = mailSelected ? mailPageColor : null;
        int surface = page == null ? colorSurface : page;
        boolean darkSurface = page == null ? dark : ColorUtils.calculateLuminance(surface) < 0.179;
        toolbarInk = page == null ? colorOnSurface : darkSurface ? Color.WHITE : Color.BLACK;
        root.setBackgroundColor(surface);
        toolbar.setBackgroundColor(surface);
        toolbar.setTitleTextColor(toolbarInk);
        int tabSurface = mensaBackground ? themed.getColor(R.color.planner_mensa_surface) : surface;
        boolean overlapsPage = overlaysBottomNavigation();
        int alpha = overlaysMail() ? 220 : 232;
        tabs.setBackgroundColor(overlapsPage ? ColorUtils.setAlphaComponent(tabSurface, alpha) : tabSurface);
        tabs.setTranslationZ(overlapsPage ? dp(1) : 0);
        tabDivider.setBackgroundColor(page == null && !mensaBackground ? themed.getColor(R.color.planner_divider) : tabSurface);
        navigationInsetPaint.setColor(tabSurface);
        root.invalidate();
        int selected = darkSurface ? 0xffff8995 : 0xffa50013;
        int unselected = darkSurface ? 0xfff0f0f0 : 0xff292929;
        ColorStateList tint = new ColorStateList(
                new int[][] { new int[] { android.R.attr.state_checked }, new int[] {} },
                new int[] { selected, unselected }
        );
        tabs.setItemIconTintList(tint);
        tabs.setItemTextColor(tint);
        tabs.setItemActiveIndicatorColor(ColorStateList.valueOf(ColorUtils.blendARGB(tabSurface, unselected, 0.085f)));
        if (active) activity.setPlannerSystemBars(darkSurface);
    }

    private void buildChrome(boolean dark, float fontScale) {
        int scroll = settings == null ? 0 : settings.getScrollY();
        if (toolbar != null) {
            workspace.removeView(toolbar);
            workspace.removeView(tabDivider);
            body.removeView(settings);
        }
        this.dark = dark;
        lastHeader = null;
        Configuration configuration = new Configuration(activity.getResources().getConfiguration());
        chromeFontScale = fontScale;
        configuration.fontScale = fontScale;
        configuration.uiMode = (configuration.uiMode & ~Configuration.UI_MODE_NIGHT_MASK) |
                (dark ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        ContextThemeWrapper material = new ContextThemeWrapper(activity, R.style.Theme_PlannerMaterial);
        material.applyOverrideConfiguration(configuration);
        themed = material;
        colorSurface = MaterialColors.getColor(themed, com.google.android.material.R.attr.colorSurface, 0);
        colorOnSurface = MaterialColors.getColor(themed, com.google.android.material.R.attr.colorOnSurface, 0);
        root.setBackgroundColor(colorSurface);

        toolbar = new MaterialToolbar(themed) {
            @Override
            public boolean dispatchTouchEvent(android.view.MotionEvent event) {
                return blocked || super.dispatchTouchEvent(event);
            }
        };
        toolbar.setBackgroundColor(colorSurface);
        toolbar.setTitleTextColor(colorOnSurface);
        toolbar.setSubtitleTextColor(MaterialColors.getColor(themed, com.google.android.material.R.attr.colorOnSurfaceVariant, colorOnSurface));
        toolbar.setMinimumHeight(dp(60));
        workspace.addView(toolbar, 0, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        tabDivider = new View(themed);
        workspace.addView(tabDivider, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        settings = new PlannerSettingsView(themed, this::emit);
        body.addView(settings, new CoordinatorLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (scroll != 0) settings.post(() -> settings.scrollTo(0, scroll));
    }

    private boolean usesNavigationRail() {
        if (root.getWidth() > 0 && root.getHeight() > 0) {
            return root.getWidth() >= dp(RAIL_MIN_WIDTH_DP) && root.getHeight() >= dp(RAIL_MIN_HEIGHT_DP);
        }
        Configuration window = activity.getResources().getConfiguration();
        return window.screenWidthDp >= RAIL_MIN_WIDTH_DP && window.screenHeightDp >= RAIL_MIN_HEIGHT_DP;
    }

    private void buildNavigation(boolean useRail) {
        if (tabs != null && tabs.getParent() instanceof ViewGroup oldParent) oldParent.removeView(tabs);
        wideNavigation = useRail;
        tabs = useRail ? new NavigationRailView(themed) : new BottomNavigationView(themed);
        tabs.setBackgroundColor(colorSurface);
        tabs.setElevation(0);
        tabs.setLabelVisibilityMode(NavigationBarView.LABEL_VISIBILITY_LABELED);
        tabs.setItemActiveIndicatorEnabled(true);
        ViewCompat.setOnApplyWindowInsetsListener(tabs, (view, insets) -> insets);
        tabs.setOnItemSelectedListener(item -> {
            if (blocked || feedAccountOpen) return false;
            String id = switch (item.getItemId()) {
                case DUALIS -> "dualis";
                case MAIL -> "mail";
                case FEED -> "feed";
                default -> "calendar";
            };
            emit("tab", id);
            return true;
        });
        tabs.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) ->
                publishTabInsets());
    }

    private void renderHeader(JSONObject header) {
        String snapshot = header.toString() + blocked + feedAccountOpen + toolbarInk;
        if (snapshot.equals(lastHeader)) return;
        lastHeader = snapshot;
        toolbar.setTitle(header.optString("title"));
        toolbar.setSubtitle(header.isNull("subtitle") ? null : header.optString("subtitle"));
        toolbar.setNavigationIcon(header.optBoolean("back") ? icon(R.drawable.planner_back) : null);
        toolbar.setNavigationContentDescription("Zurück");
        toolbar.setNavigationOnClickListener(ignored -> {
            if (!blocked) emit("headerBack", null);
        });
        Menu menu = toolbar.getMenu();
        menu.clear();
        if (header.optBoolean("showFeedAccount")) {
            addAction(menu, "Feed-Konto", R.drawable.planner_feed_account, "openFeedAccount");
        }
        if (header.optBoolean("today")) addAction(menu, "Heute", 0, "today");
        if (header.optBoolean("share")) addAction(menu, "Stundenplan teilen", R.drawable.planner_share, "shareCalendar");
        JSONArray profiles = header.optJSONArray("profiles");
        if (profiles != null) addProfiles(menu, profiles);
        JSONObject modules = header.optJSONObject("hiddenModules");
        if (modules != null) {
            String label = modules.optBoolean("showing") ? "Ausgeblendete Module ausblenden"
                    : modules.optInt("count") + " ausgeblendete Module anzeigen";
            MenuItem filter = menu.add(label).setIcon(icon(R.drawable.planner_filter));
            if (modules.optBoolean("showing") && filter.getIcon() != null) {
                filter.getIcon().setTint(MaterialColors.getColor(themed, androidx.appcompat.R.attr.colorPrimary, toolbarInk));
            }
            filter.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
            attachAction(filter, "toggleHiddenModules", null);
        }
        if (header.optBoolean("showSettings")) addAction(menu, "Einstellungen", R.drawable.planner_settings, "openSettings");
    }

    private void renderTabs(JSONObject state, String selected) {
        Menu menu = tabs.getMenu();
        String mail = state.optString("mailLabel", "");
        boolean hasMail = !mail.isEmpty();
        boolean hasFeed = state.optBoolean("feedEnabled");
        if (menu.size() == 0 || hasMail != (menu.findItem(MAIL) != null) || hasFeed != (menu.findItem(FEED) != null)) {
            menu.clear();
            addTab(menu, CALENDAR, "Kalender", R.drawable.planner_calendar);
            if (hasFeed) addTab(menu, FEED, "Feed", R.drawable.planner_feed);
            addTab(menu, DUALIS, "Dualis", R.drawable.planner_school);
            if (hasMail) addTab(menu, MAIL, "Mail", R.drawable.planner_mail);
        }
        if (hasMail) MenuItemCompat.setContentDescription(menu.findItem(MAIL), mail);
        int id = switch (selected) {
            case "dualis" -> DUALIS;
            case "mail" -> hasMail ? MAIL : CALENDAR;
            case "feed" -> hasFeed ? FEED : CALENDAR;
            default -> CALENDAR;
        };
        menu.findItem(id).setChecked(true);
        for (int i = 0; i < menu.size(); i++) menu.getItem(i).setEnabled(!blocked);
    }

    private void addTab(Menu menu, int id, String title, int icon) {
        menu.add(Menu.NONE, id, Menu.NONE, title).setIcon(icon);
    }

    private void addAction(Menu menu, String title, int icon, String name) {
        MenuItem item = menu.add(title);
        if (icon != 0) item.setIcon(icon(icon));
        item.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
        attachAction(item, name, null);
    }

    private void addProfiles(Menu menu, JSONArray profiles) {
        SubMenu group = menu.addSubMenu("Kursprofile");
        group.getItem().setIcon(icon(R.drawable.planner_profiles));
        group.getItem().setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
        group.getItem().setEnabled(!blocked);
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject profile = profiles.optJSONObject(i);
            if (profile == null) continue;
            String id = profile.optString("id");
            String label = profile.optString("label");
            boolean primary = profile.optBoolean("primary");
            MenuItem item = group.add(primary ? label + " · Hauptprofil" : label);
            item.setCheckable(true).setChecked(profile.optBoolean("selected"));
            attachAction(item, "viewProfile", id);
        }
        attachAction(group.add("Profile verwalten"), "manageProfiles", null);
    }

    private void attachAction(MenuItem item, String name, Object value) {
        item.setEnabled(!blocked && !feedAccountOpen);
        item.setOnMenuItemClickListener(ignored -> {
            if (blocked || feedAccountOpen) return false;
            emit(name, value);
            return true;
        });
    }

    private Drawable icon(int resource) {
        Drawable drawable = AppCompatResources.getDrawable(themed, resource);
        if (drawable != null) drawable.mutate().setTint(toolbarInk);
        return drawable;
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    private void applyInsets(WindowInsetsCompat insets) {
        if (tabs == null) return;
        Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        int[] position = new int[2];
        root.getLocationInWindow(position);
        View decor = root.getRootView();
        boolean reserveBars = active;
        int imeBottom = mailSelected || feedSelected || plannerSelected ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
        updateTabVisibility(imeBottom > bars.bottom);
        int left = reserveBars ? Math.max(0, bars.left - position[0]) : 0;
        int top = reserveBars ? Math.max(0, bars.top - position[1]) : 0;
        int right = reserveBars ? Math.max(0, bars.right - (decor.getWidth() - position[0] - root.getWidth())) : 0;
        int gapBelow = Math.max(0, decor.getHeight() - position[1] - root.getHeight());
        boolean mailOverlaps = overlaysMail() && imeBottom <= bars.bottom;
        mailNavigationInset = mailOverlaps ? Math.max(0, bars.bottom - gapBelow) : 0;
        if (overlaysBottomNavigation() && tabs.getLayoutParams() instanceof CoordinatorLayout.LayoutParams params
                && params.bottomMargin != mailNavigationInset) {
            params.bottomMargin = mailNavigationInset;
            tabs.setLayoutParams(params);
        }
        int bottom = reserveBars && !mailOverlaps ? Math.max(0, Math.max(bars.bottom, imeBottom) - gapBelow) : 0;
        if (root.getPaddingLeft() != left || root.getPaddingTop() != top ||
                root.getPaddingRight() != right || root.getPaddingBottom() != bottom) {
            root.setPadding(left, top, right, bottom);
        }
    }

    private void updateTabVisibility(boolean keyboardVisible) {
        int visibility = tabsVisible && (wideNavigation || !keyboardVisible) && !feedAccountOpen
                ? View.VISIBLE : View.GONE;
        // Keep the planner's bottom inset while a sheet covers the tabs.
        boolean reserveBottomSpace = blocked && !keyboardVisible && !wideNavigation
                && (plannerSelected || feedSelected);
        tabs.setVisibility(reserveRailSpace || reserveBottomSpace ? View.INVISIBLE : visibility);
        tabDivider.setVisibility(wideNavigation || overlaysBottomNavigation() ? View.GONE : visibility);
        publishTabInsets();
    }

    private void positionTabs() {
        ViewGroup target = wideNavigation ? root : overlaysBottomNavigation() ? body : workspace;
        if (tabs.getParent() == target) return;
        if (tabs.getParent() instanceof ViewGroup oldParent) oldParent.removeView(tabs);
        if (wideNavigation) {
            root.addView(tabs, 0, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.MATCH_PARENT));
        } else if (overlaysBottomNavigation()) {
            CoordinatorLayout.LayoutParams params = new CoordinatorLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            params.gravity = Gravity.BOTTOM;
            body.addView(tabs, params);
        } else {
            workspace.addView(tabs, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
    }

    private void publishTabInsets() {
        boolean coversPlanner = !wideNavigation && (plannerSelected || feedSelected) && tabs.getVisibility() != View.GONE;
        int height = coversPlanner ? Math.max(dp(58), tabs.getHeight()) : 0;
        int cssHeight = Math.round(height / activity.getResources().getDisplayMetrics().density);
        String script = "document.documentElement.style.setProperty('--planner-content-bottom','" + cssHeight + "px');";
        if (Objects.equals(tabInsetsSnapshot, script)) return;
        tabInsetsSnapshot = script;
        webView.evaluateJavascript(script, null);
    }

    private void emit(String name, Object value) {
        if (action != null) action.accept(name, value);
    }
}
