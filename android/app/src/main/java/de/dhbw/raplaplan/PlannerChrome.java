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

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Objects;
import java.util.function.BiConsumer;

final class PlannerChrome {
    private static final int CALENDAR = 1;
    private static final int DUALIS = 2;
    private static final int MAIL = 3;
    private static final int FEED = 4;

    private final MainActivity activity;
    private final CoordinatorLayout body;
    private final WebView webView;
    private final LinearLayout root;
    private final Paint navigationInsetPaint = new Paint();
    private MaterialToolbar toolbar;
    private BottomNavigationView tabs;
    private View tabDivider;
    private PlannerSettingsView settings;
    private Context themed;
    private int colorOnSurface;
    private int toolbarInk;
    private ColorStateList defaultTabIconTint;
    private ColorStateList defaultTabTextColor;
    private ColorStateList defaultTabIndicator;
    private Integer mailPageColor;
    private boolean mailSelected;
    private boolean feedSelected;
    private boolean feedAccountOpen;
    private String feedInsetsSnapshot;
    private boolean tabsVisible;
    private int colorSurface;
    private boolean dark;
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
        root.setOrientation(LinearLayout.VERTICAL);
        root.addView(body, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        content.addView(root, frame);

        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            applyInsets(insets);
            return insets;
        });
        root.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(view);
            if (insets != null) applyInsets(insets);
        });
    }

    void render(JSONObject model, BiConsumer<String, Object> action) {
        this.model = model;
        this.action = action;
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

    private void render() {
        int nightMode = activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        String theme = model.optString("theme");
        boolean useDark = "dark".equals(theme) || ("auto".equals(theme) && nightMode == Configuration.UI_MODE_NIGHT_YES);
        if (toolbar == null || useDark != dark) buildChrome(useDark);

        JSONObject header = model.optJSONObject("header");
        JSONObject tabModel = model.optJSONObject("tabs");
        JSONObject settingsModel = model.optJSONObject("settings");
        boolean hasTabs = tabModel != null && tabModel.optBoolean("visible");
        active = header != null || hasTabs;
        blocked = tabModel != null && tabModel.optBoolean("blocked");
        String selected = tabModel == null || tabModel.isNull("selected") ? "" : tabModel.optString("selected");
        tabsVisible = hasTabs && !selected.isEmpty() && !blocked;
        mailSelected = tabsVisible && "mail".equals(selected);
        feedSelected = tabsVisible && "feed".equals(selected);
        feedAccountOpen = feedSelected && tabModel.optBoolean("feedAccountOpen");
        positionTabs();
        boolean mensaBackground = tabsVisible && "calendar".equals(selected) && tabModel.optBoolean("mensaBackground");
        renderSurfaces(mensaBackground);
        toolbar.setVisibility(header == null || blocked ? View.GONE : View.VISIBLE);
        toolbar.setAlpha(feedAccountOpen ? 0.62f : 1f);
        toolbar.setImportantForAccessibility(feedAccountOpen ? View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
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
        tabs.setBackgroundColor(feedSelected ? ColorUtils.setAlphaComponent(tabSurface, 232) : tabSurface);
        tabDivider.setBackgroundColor(page == null && !mensaBackground ? themed.getColor(R.color.planner_divider) : tabSurface);
        navigationInsetPaint.setColor(tabSurface);
        root.invalidate();
        if (page == null) {
            tabs.setItemIconTintList(defaultTabIconTint);
            tabs.setItemTextColor(defaultTabTextColor);
            tabs.setItemActiveIndicatorColor(defaultTabIndicator);
        } else {
            int selected = darkSurface ? 0xffff8995 : 0xffa50013;
            ColorStateList tint = new ColorStateList(
                    new int[][] { new int[] { android.R.attr.state_checked }, new int[] {} },
                    new int[] { selected, toolbarInk }
            );
            tabs.setItemIconTintList(tint);
            tabs.setItemTextColor(tint);
            tabs.setItemActiveIndicatorColor(ColorStateList.valueOf(darkSurface ? 0xff333333 : 0xfff1f1f1));
        }
        if (active) activity.setPlannerSystemBars(darkSurface);
    }

    private void buildChrome(boolean dark) {
        int scroll = settings == null ? 0 : settings.getScrollY();
        if (toolbar != null) {
            root.removeView(toolbar);
            ((ViewGroup) tabs.getParent()).removeView(tabs);
            root.removeView(tabDivider);
            body.removeView(settings);
        }
        this.dark = dark;
        lastHeader = null;
        Configuration configuration = new Configuration(activity.getResources().getConfiguration());
        configuration.uiMode = (configuration.uiMode & ~Configuration.UI_MODE_NIGHT_MASK) |
                (dark ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        ContextThemeWrapper material = new ContextThemeWrapper(activity, R.style.Theme_PlannerMaterial);
        material.applyOverrideConfiguration(configuration);
        themed = material;
        colorSurface = MaterialColors.getColor(themed, com.google.android.material.R.attr.colorSurface, 0);
        colorOnSurface = MaterialColors.getColor(themed, com.google.android.material.R.attr.colorOnSurface, 0);
        root.setBackgroundColor(colorSurface);

        toolbar = new MaterialToolbar(themed);
        toolbar.setBackgroundColor(colorSurface);
        toolbar.setTitleTextColor(colorOnSurface);
        toolbar.setSubtitleTextColor(MaterialColors.getColor(themed, com.google.android.material.R.attr.colorOnSurfaceVariant, colorOnSurface));
        root.addView(toolbar, 0, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(60)));

        tabs = new BottomNavigationView(themed);
        tabs.setBackgroundColor(colorSurface);
        tabs.setElevation(0);
        tabs.setLabelVisibilityMode(NavigationBarView.LABEL_VISIBILITY_LABELED);
        defaultTabIconTint = tabs.getItemIconTintList();
        defaultTabTextColor = tabs.getItemTextColor();
        defaultTabIndicator = tabs.getItemActiveIndicatorColor();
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
        tabDivider = new View(themed);
        tabDivider.setBackgroundColor(themed.getColor(R.color.planner_divider));
        root.addView(tabDivider, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));
        root.addView(tabs, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        tabs.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) ->
                publishFeedInsets());

        settings = new PlannerSettingsView(themed, this::emit);
        body.addView(settings, new CoordinatorLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (scroll != 0) settings.post(() -> settings.scrollTo(0, scroll));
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
        if (header.optBoolean("showSettings")) addAction(menu, "Einstellungen", R.drawable.planner_settings, "openSettings", true);
        if (header.optBoolean("showFeedAccount")) {
            addAction(menu, "Feed-Konto", R.drawable.planner_feed_account, "openFeedAccount", true);
        }
        if (header.optBoolean("today")) addAction(menu, "Heute", 0, "today", true);
        if (header.optBoolean("share")) addAction(menu, "Stundenplan teilen", R.drawable.planner_share, "shareCalendar", false);
        JSONArray profiles = header.optJSONArray("profiles");
        if (profiles != null) addProfiles(menu, profiles);
        JSONObject modules = header.optJSONObject("hiddenModules");
        if (modules != null) {
            String label = modules.optBoolean("showing") ? "Ausgeblendete Module ausblenden"
                    : modules.optInt("count") + " ausgeblendete Module anzeigen";
            addAction(menu, label, 0, "toggleHiddenModules", false);
        }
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

    private void addAction(Menu menu, String title, int icon, String name, boolean show) {
        MenuItem item = menu.add(title);
        if (icon != 0) item.setIcon(icon(icon));
        item.setShowAsAction(show ? MenuItem.SHOW_AS_ACTION_ALWAYS : MenuItem.SHOW_AS_ACTION_NEVER);
        attachAction(item, name, null);
    }

    private void addProfiles(Menu menu, JSONArray profiles) {
        Menu group = menu.addSubMenu("Kursprofile");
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
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject profile = profiles.optJSONObject(i);
            if (profile == null || profile.optBoolean("primary")) continue;
            String id = profile.optString("id");
            String label = profile.optString("label");
            attachAction(group.add(label + " als Hauptprofil festlegen"), "makePrimary", id);
            attachAction(group.add(label + " löschen"), "removeProfile", id);
        }
        attachAction(group.add("Profil erstellen"), "addCourse", null);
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
        boolean reserveBars = active && !blocked;
        int imeBottom = mailSelected || feedSelected ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
        updateTabVisibility(imeBottom > bars.bottom);
        int left = reserveBars ? Math.max(0, bars.left - position[0]) : 0;
        int top = reserveBars ? Math.max(0, bars.top - position[1]) : 0;
        int right = reserveBars ? Math.max(0, bars.right - (decor.getWidth() - position[0] - root.getWidth())) : 0;
        int bottom = reserveBars ? Math.max(0, Math.max(bars.bottom, imeBottom)
                - (decor.getHeight() - position[1] - root.getHeight())) : 0;
        if (root.getPaddingLeft() != left || root.getPaddingTop() != top ||
                root.getPaddingRight() != right || root.getPaddingBottom() != bottom) {
            root.setPadding(left, top, right, bottom);
        }
    }

    private void updateTabVisibility(boolean mailKeyboardVisible) {
        int visibility = tabsVisible && !mailKeyboardVisible && !feedAccountOpen ? View.VISIBLE : View.GONE;
        tabs.setVisibility(visibility);
        tabDivider.setVisibility(feedSelected ? View.GONE : visibility);
        publishFeedInsets();
    }

    private void positionTabs() {
        ViewGroup target = feedSelected ? body : root;
        if (tabs.getParent() != target) {
            ((ViewGroup) tabs.getParent()).removeView(tabs);
            if (feedSelected) {
                CoordinatorLayout.LayoutParams params = new CoordinatorLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                params.gravity = Gravity.BOTTOM;
                body.addView(tabs, params);
            } else {
                root.addView(tabs, new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            }
        }
    }

    private void publishFeedInsets() {
        int height = tabs.getVisibility() == View.VISIBLE ? Math.max(dp(58), tabs.getHeight()) : 0;
        int cssHeight = Math.round(height / activity.getResources().getDisplayMetrics().density);
        String script = feedSelected
                ? "document.documentElement.dataset.plannerAndroidFeedOverlay='';"
                    + "document.documentElement.style.setProperty('--planner-feed-tab-height','" + cssHeight + "px');"
                : "delete document.documentElement.dataset.plannerAndroidFeedOverlay;";
        if (Objects.equals(feedInsetsSnapshot, script)) return;
        feedInsetsSnapshot = script;
        webView.evaluateJavascript(script, null);
    }

    private void emit(String name, Object value) {
        if (action != null) action.accept(name, value);
    }
}
