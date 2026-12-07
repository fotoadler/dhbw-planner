package de.dhbw.raplaplan;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativePlannerUI")
public class NativePlannerUIPlugin extends Plugin {
    @PluginMethod
    public void render(PluginCall call) {
        String body = call.getString("model");
        if (body == null) {
            call.reject("Missing planner UI model");
            return;
        }
        try {
            JSONObject model = new JSONObject(body);
            getActivity().runOnUiThread(() -> {
                if (!(getActivity() instanceof MainActivity) ||
                        !((MainActivity) getActivity()).renderPlannerUI(model, this::sendAction)) {
                    call.reject("Native planner shell unavailable");
                    return;
                }
                call.resolve();
            });
        } catch (JSONException error) {
            call.reject("Invalid planner UI model");
        }
    }

    private void sendAction(String action, Object value) {
        JSObject message = new JSObject();
        message.put("action", action);
        if (value != null) message.put("value", value);
        notifyListeners("plannerAction", message);
    }
}
