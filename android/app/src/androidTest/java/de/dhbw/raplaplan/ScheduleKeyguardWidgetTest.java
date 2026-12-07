package de.dhbw.raplaplan;

import static org.junit.Assert.*;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Bundle;
import android.view.View;
import android.widget.TextView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class ScheduleKeyguardWidgetTest {
    private final Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
    // Fixed Berlin day: test results do not depend on the emulator's clock or timezone.
    private final long now=1794646800000L;
    private JSONObject event(String title,String room,long start,long end) throws Exception {
        return new JSONObject().put("title",title).put("room",room).put("start",start).put("end",end);
    }
    private JSONObject data(JSONArray events) throws Exception {
        return new JSONObject().put("unlocked",true).put("profileId","profile +/&").put("days",new JSONArray().put(new JSONObject()
            .put("date",ScheduleWidgetProvider.format(now,"yyyy-MM-dd")).put("known",true).put("events",events)));
    }
    private View render(Context themed,JSONObject data,long instant,int size) {
        return render(themed,data,instant,size,240);
    }
    private View render(Context themed,JSONObject data,long instant,int size,int widthDp) {
        Bundle options=new Bundle();options.putInt(AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY,AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD);
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,widthDp);
        return ScheduleWidgetProvider.render(themed,1000+size,data,instant,size,options).apply(themed,null);
    }
    private String text(View view,int id){return ((TextView)view.findViewById(id)).getText().toString();}
    @Test public void allThreeProvidersAreEligibleAndDeclareSafeInitialKeyguardLayout() {
        AppWidgetManager manager=AppWidgetManager.getInstance(context);
        for(Class<?> provider:new Class<?>[]{ScheduleSmallWidget.class,ScheduleMediumWidget.class,ScheduleLargeWidget.class}) {
            AppWidgetProviderInfo info=manager.getInstalledProviders().stream().filter(p->p.provider.equals(new ComponentName(context,provider))).findFirst().orElse(null);
            assertNotNull(info);
            assertTrue((info.widgetCategory&AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD)!=0);
            assertTrue((info.widgetCategory&AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN)!=0);
            assertEquals(R.layout.schedule_widget_keyguard,info.initialKeyguardLayout);
        }
    }
    @Test public void selectsCurrentThenNextLectureAtExactBoundariesAndKeepsRoomInEverySize() throws Exception {
        JSONObject snapshot=data(new JSONArray()
            .put(event("Vergangene Vorlesung","Alt",now-7200000,now-3600000))
            .put(event("Medienwirtschaft","RV 201",now-1800000,now+1800000))
            .put(event("Marketing","RV 203",now+2700000,now+6300000)));
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
            for(int size=1;size<=3;size++) {
                View view=render(context,snapshot,now,size);
                assertTrue(text(view,R.id.widget_keyguard_status).startsWith("Jetzt · "));
                assertEquals("Medienwirtschaft",text(view,R.id.widget_keyguard_title));
                assertEquals("RV 201",text(view,R.id.widget_keyguard_detail));
                assertEquals("Jetzt · "+ScheduleWidgetProvider.format(now-1800000,"HH:mm")+" – "+ScheduleWidgetProvider.format(now+1800000,"HH:mm"),text(view,R.id.widget_keyguard_status));
                assertFalse(view.findViewById(R.id.widget_keyguard_card).getContentDescription().toString().contains("Vergangene"));
                view=render(context,snapshot,now+1800000,size);
                assertTrue(text(view,R.id.widget_keyguard_status).startsWith("Als Nächstes · "));
                assertEquals("Marketing",text(view,R.id.widget_keyguard_title));
                assertTrue(text(render(context,snapshot,now+2700000,size),R.id.widget_keyguard_status).startsWith("Jetzt · "));
                assertEquals("Für heute geschafft",text(render(context,snapshot,now+6300000,size),R.id.widget_keyguard_title));
            }
        });
    }
    @Test public void lockedMissingUnknownAndFreeStatesNeverLeakCachedLecture() throws Exception {
        JSONObject cached=data(new JSONArray().put(event("Private lecture","Secret room",now-1000,now+3600000)));
        String[] expected={"Widgets freischalten","Stundenplan öffnen","Stundenplan öffnen","Heute keine Vorlesung"};
        for(int state=0;state<4;state++) {
            JSONObject snapshot=new JSONObject(cached.toString());
            if(state==0)snapshot.put("unlocked",false);
            if(state==1)snapshot.put("profileId","");
            if(state==2)snapshot.getJSONArray("days").getJSONObject(0).put("known",false);
            if(state==3)snapshot.getJSONArray("days").getJSONObject(0).put("events",new JSONArray());
            final int selected=state;
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                View view=render(context,snapshot,now,2);
                assertEquals(expected[selected],text(view,R.id.widget_keyguard_title));
                assertFalse(text(view,R.id.widget_keyguard_status).contains(" · "));
                assertFalse(view.findViewById(R.id.widget_keyguard_card).getContentDescription().toString().contains("Private lecture"));
                assertFalse(view.findViewById(R.id.widget_keyguard_card).getContentDescription().toString().contains("Secret room"));
                assertTrue(view.findViewById(R.id.widget_keyguard_card).isClickable());
                assertFalse("Transparent system allocation must not intercept taps",view.isClickable());
            });
        }
    }
    @Test public void rendersAdaptiveRectanglesInLightDarkAndLargeText() throws Exception {
        JSONObject snapshot=data(new JSONArray().put(event("Medienwirtschaft","RV 201",now-1800000,now+1800000)));
        File output=new File(context.getExternalFilesDir(null),"widget-qa");output.mkdirs();
        for(int night:new int[]{Configuration.UI_MODE_NIGHT_NO,Configuration.UI_MODE_NIGHT_YES})for(float scale:new float[]{1f,1.3f,2f})for(int[] dimensions:new int[][]{{240,180},{360,220},{180,160}}) {
            Configuration config=new Configuration(context.getResources().getConfiguration());
            config.uiMode=(config.uiMode&~Configuration.UI_MODE_NIGHT_MASK)|night;config.fontScale=scale;
            Context themed=context.createConfigurationContext(config);
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                View view=render(themed,snapshot,now,2,dimensions[0]);
                float density=themed.getResources().getDisplayMetrics().density;
                int width=(int)(dimensions[0]*density),height=(int)(dimensions[1]*density);
                view.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));view.layout(0,0,width,height);
                View card=view.findViewById(R.id.widget_keyguard_card);
                assertTrue("Card must fit inside host",card.getBottom()<=height);
                if(scale==1f)assertTrue("Normal lecture card must remain compact",card.getHeight()/density<=110);
                TextView title=view.findViewById(R.id.widget_keyguard_title),room=view.findViewById(R.id.widget_keyguard_detail);
                assertTrue("Room must follow title closely",room.getTop()-title.getBottom()<=5*density);
                for(int id:new int[]{R.id.widget_keyguard_status,R.id.widget_keyguard_title,R.id.widget_keyguard_detail}){
                    TextView label=view.findViewById(id);
                    assertTrue("Text must fit vertically",label.getBottom()+card.getPaddingBottom()<=card.getHeight());
                    assertNotNull(label.getLayout());
                    assertTrue("Visible line must fit: "+label.getText()+", "+dimensions[0]+"x"+dimensions[1]+", font "+scale+", text height "+label.getLayout().getHeight()+", label height "+label.getHeight(),label.getLayout().getHeight()<=label.getHeight()-label.getCompoundPaddingTop()-label.getCompoundPaddingBottom());
                    for(int line=0;line<label.getLayout().getLineCount();line++)assertEquals("Essential sample text must not be truncated",0,label.getLayout().getEllipsisCount(line));
                }
                Bitmap bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);view.draw(new Canvas(bitmap));
                String name="android-keyguard-"+(night==Configuration.UI_MODE_NIGHT_YES?"dark":"light")+"-"+scale+"-"+dimensions[0]+"x"+dimensions[1]+".png";
                try(FileOutputStream stream=new FileOutputStream(new File(output,name))){bitmap.compress(Bitmap.CompressFormat.PNG,100,stream);}catch(Exception error){throw new RuntimeException(error);}
            });
        }
    }
    @Test public void longTitleKeepsRoomVisibleAndFullAccessibleTextWithoutFillingTallSlot() throws Exception {
        String lecture="Strategisches Medienmanagement und internationale Unternehmenskommunikation";
        JSONObject snapshot=data(new JSONArray().put(event(lecture,"RV 201",now-1000,now+3600000)));
        for(float scale:new float[]{1f,2f})for(int[] dimensions:new int[][]{{180,160},{360,600}}){
            Configuration config=new Configuration(context.getResources().getConfiguration());config.fontScale=scale;
            Context themed=context.createConfigurationContext(config);
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                View view=render(themed,snapshot,now,2,dimensions[0]);
                float density=themed.getResources().getDisplayMetrics().density;
                int width=(int)(dimensions[0]*density),height=(int)(dimensions[1]*density);
                view.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));view.layout(0,0,width,height);
                View card=view.findViewById(R.id.widget_keyguard_card);
                TextView title=view.findViewById(R.id.widget_keyguard_title),room=view.findViewById(R.id.widget_keyguard_detail);
                assertTrue(card.getContentDescription().toString().contains(lecture));
                assertTrue("Long title must keep a bounded two-line presentation",title.getLineCount()<=2);
                assertTrue("Room remains within compact card",room.getBottom()+card.getPaddingBottom()<=card.getHeight());
                assertTrue("Room text must fit: font "+scale+", host "+dimensions[0]+"x"+dimensions[1]+", layout "+room.getLayout().getHeight()+", view "+room.getHeight(),room.getLayout().getHeight()<=room.getHeight());
                assertEquals(0,room.getLayout().getEllipsisCount(0));
                assertTrue("Room directly follows title",room.getTop()-title.getBottom()<=5*density);
                assertTrue("Card must fit small host",card.getBottom()<=height);
                if(dimensions[1]==600)assertTrue("Tall OS slot must not expand our card",card.getHeight()/density<240);
            });
        }
    }
    @Test public void exportsCurrentNextAndFreeWidgetScreenshots() throws Exception {
        long captureNow=System.currentTimeMillis(),slot=(captureNow/1800000L)*1800000L;
        JSONObject current=event("Medienwirtschaft","RV 201",slot-1800000L,slot+3600000L);
        JSONObject upcoming=event("Marketing","RV 203",slot+5400000L,slot+9000000L);
        JSONArray[] events={new JSONArray().put(current).put(upcoming),new JSONArray().put(upcoming),new JSONArray()};
        String[] states={"current","next","free"};
        String[] expected={"Jetzt","Als Nächstes","Heute keine Vorlesung"};
        File output=new File(context.getExternalFilesDir(null),"widget-qa");output.mkdirs();
        JSONArray manifest=new JSONArray();
        for(int state=0;state<states.length;state++) {
            JSONObject snapshot=new JSONObject().put("unlocked",true).put("profileId","native-screenshot").put("updatedAt",captureNow)
                .put("days",new JSONArray().put(new JSONObject().put("date",ScheduleWidgetProvider.format(captureNow,"yyyy-MM-dd"))
                    .put("known",true).put("events",events[state])));
            final int selected=state;
            manifest.put(new JSONObject().put("state",states[state]).put("snapshot",snapshot));
            for(int night:new int[]{Configuration.UI_MODE_NIGHT_NO,Configuration.UI_MODE_NIGHT_YES}) {
                Configuration config=new Configuration(context.getResources().getConfiguration());
                config.uiMode=(config.uiMode&~Configuration.UI_MODE_NIGHT_MASK)|night;config.fontScale=1f;
                Context themed=context.createConfigurationContext(config);
                InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                    View view=render(themed,snapshot,captureNow,2);
                    assertTrue(text(view,selected==2?R.id.widget_keyguard_title:R.id.widget_keyguard_status).startsWith(expected[selected]));
                    float density=themed.getResources().getDisplayMetrics().density;
                    int width=(int)(240*density),height=(int)(180*density);
                    view.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));view.layout(0,0,width,height);
                    Bitmap bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);view.draw(new Canvas(bitmap));
                    String name="android-widget-"+states[selected]+"-"+(night==Configuration.UI_MODE_NIGHT_YES?"dark":"light")+".png";
                    try(FileOutputStream stream=new FileOutputStream(new File(output,name))){bitmap.compress(Bitmap.CompressFormat.PNG,100,stream);}catch(Exception error){throw new RuntimeException(error);}
                });
            }
        }
        JSONObject details=new JSONObject().put("renderedAtEpochMs",captureNow).put("timeZone","Europe/Berlin")
            .put("renderedAtBerlin",ScheduleWidgetProvider.format(captureNow,"yyyy-MM-dd HH:mm:ss"))
            .put("source","Production Android keyguard RemoteViews, standalone native render, simulated timetable")
            .put("widthDp",240).put("heightDp",180).put("states",manifest);
        try(FileOutputStream stream=new FileOutputStream(new File(output,"android-widget-capture.json"))){stream.write(details.toString(2).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
    }
    /** Emulator-only fixture; the installed production provider updates the real system host. */
    @Test public void seedSystemLockScreenWidget() throws Exception {
        String state=InstrumentationRegistry.getArguments().getString("widgetState","current");
        long captureNow=System.currentTimeMillis(),slot=(captureNow/1800000L)*1800000L;
        JSONArray events=new JSONArray();
        if("current".equals(state))events.put(event("Medienwirtschaft","RV 201",slot-1800000L,slot+3600000L));
        if("current".equals(state)||"next".equals(state))events.put(event("Marketing","RV 203",slot+5400000L,slot+9000000L));
        if("finished".equals(state))events.put(event("Medienwirtschaft","RV 201",slot-7200000L,slot-1800000L));
        if("locked".equals(state)||"missing".equals(state)||"unknown".equals(state))events.put(event("Medienwirtschaft","RV 201",slot-1800000L,slot+3600000L));
        JSONObject snapshot=new JSONObject().put("version",1).put("unlocked",!"locked".equals(state))
            .put("profileId","missing".equals(state)?"":"native-screenshot").put("course","RV-WMKMM24B").put("updatedAt",captureNow)
            .put("days",new JSONArray().put(new JSONObject().put("date",ScheduleWidgetProvider.format(captureNow,"yyyy-MM-dd"))
                .put("known",!"unknown".equals(state)).put("events",events)));
        assertTrue(context.getSharedPreferences("schedule_widgets",0).edit().putString("schedule.v1",snapshot.toString()).commit());
        ScheduleWidgetProvider.updateAll(context);
        File output=new File(context.getExternalFilesDir(null),"widget-qa");output.mkdirs();
        JSONArray hosts=new JSONArray();
        AppWidgetManager manager=AppWidgetManager.getInstance(context);
        for(Class<?> provider:new Class<?>[]{ScheduleSmallWidget.class,ScheduleMediumWidget.class,ScheduleLargeWidget.class})for(int id:manager.getAppWidgetIds(new ComponentName(context,provider))){
            Bundle options=manager.getAppWidgetOptions(id);
            JSONObject host=new JSONObject().put("id",id).put("provider",provider.getSimpleName());
            for(String key:new String[]{AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY})host.put(key,options.getInt(key,-1));
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                View view=ScheduleWidgetProvider.render(context,id,snapshot,captureNow,2,options).apply(context,null);
                float density=context.getResources().getDisplayMetrics().density;
                int width=Math.round(options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,360)*density),height=Math.round(options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,300)*density);
                view.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));view.layout(0,0,width,height);
                try{host.put("measuredCardHeightDp",view.findViewById(R.id.widget_keyguard_card).getHeight()/density);}catch(Exception error){throw new RuntimeException(error);}
            });
            hosts.put(host);
        }
        JSONObject metadata=new JSONObject().put("state",state).put("seededAtEpochMs",captureNow)
            .put("seededAtBerlin",ScheduleWidgetProvider.format(captureNow,"yyyy-MM-dd HH:mm:ss")).put("snapshot",snapshot).put("realHostOptions",hosts);
        try(FileOutputStream stream=new FileOutputStream(new File(output,"system-widget-"+state+".json"))){stream.write(metadata.toString(2).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
    }
}
