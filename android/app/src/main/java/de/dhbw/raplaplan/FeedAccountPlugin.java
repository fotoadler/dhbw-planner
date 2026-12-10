package de.dhbw.raplaplan;

import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;

import androidx.credentials.CreateCredentialResponse;
import androidx.credentials.CreatePasswordRequest;
import androidx.credentials.CreatePublicKeyCredentialRequest;
import androidx.credentials.CreatePublicKeyCredentialResponse;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.GetPublicKeyCredentialOption;
import androidx.credentials.PublicKeyCredential;
import androidx.credentials.exceptions.CreateCredentialCancellationException;
import androidx.credentials.exceptions.CreateCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

@CapacitorPlugin(name = "FeedAccount")
public class FeedAccountPlugin extends Plugin {
    private static final String DOMAIN = "dhbw-planner.web.app";

    @PluginMethod
    public void pasteCode(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            android.content.ClipData clip = clipboard == null ? null : clipboard.getPrimaryClip();
            CharSequence text = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).getText();
            call.resolve(new JSObject().put("text", text == null ? "" : text.toString()));
        });
    }

    @PluginMethod
    public void savePassword(PluginCall call) {
        String email = call.getString("email");
        String password = call.getString("password");
        if (email == null || email.isEmpty() || password == null || password.isEmpty()) {
            call.reject("Die Zugangsdaten fehlen.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                CredentialManager.create(getActivity()).createCredentialAsync(getActivity(),
                    new CreatePasswordRequest(email, password), null, Runnable::run,
                    new CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException>() {
                        @Override public void onResult(CreateCredentialResponse response) { call.resolve(); }
                        @Override public void onError(CreateCredentialException error) { call.resolve(); }
                    });
            } catch (RuntimeException error) {
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void performPasskey(PluginCall call) {
        if (Build.VERSION.SDK_INT < 28) {
            call.reject("Passkeys erfordern Android 9 oder neuer.", "UNAVAILABLE");
            return;
        }
        JSObject options = call.getObject("options");
        String action = call.getString("action");
        boolean register = "register".equals(action);
        JSObject rp = options == null ? null : options.getJSObject("rp");
        String domain = options == null ? null : register && rp != null ? rp.getString("id") : options.getString("rpId");
        if (!DOMAIN.equals(domain) || !(register || "login".equals(action))) {
            call.reject("Die Passkey-Anfrage ist ungültig.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                CredentialManager manager = CredentialManager.create(getActivity());
                if (register) createPasskey(manager, call, options.toString());
                else getPasskey(manager, call, options.toString());
            } catch (RuntimeException error) {
                call.reject("Der Passkey-Dialog konnte nicht geöffnet werden.", "UNAVAILABLE");
            }
        });
    }

    private void createPasskey(CredentialManager manager, PluginCall call, String options) {
        manager.createCredentialAsync(getActivity(), new CreatePublicKeyCredentialRequest(options), null,
            Runnable::run, new CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException>() {
                @Override public void onResult(CreateCredentialResponse result) {
                    if (result instanceof CreatePublicKeyCredentialResponse) {
                        resolveCredential(call, ((CreatePublicKeyCredentialResponse) result).getRegistrationResponseJson());
                    } else call.reject("Das Gerät hat keinen Passkey geliefert.");
                }
                @Override public void onError(CreateCredentialException error) {
                    if (error instanceof CreateCredentialCancellationException) call.reject("Passkey-Dialog geschlossen.", "CANCELLED");
                    else call.reject("Passkeys sind auf diesem Gerät gerade nicht verfügbar.", "UNAVAILABLE");
                }
            });
    }

    private void getPasskey(CredentialManager manager, PluginCall call, String options) {
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetPublicKeyCredentialOption(options)).build();
        manager.getCredentialAsync(getActivity(), request, null, Runnable::run,
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override public void onResult(GetCredentialResponse result) {
                    if (result.getCredential() instanceof PublicKeyCredential) {
                        resolveCredential(call, ((PublicKeyCredential) result.getCredential()).getAuthenticationResponseJson());
                    } else call.reject("Das Gerät hat keinen Passkey geliefert.");
                }
                @Override public void onError(GetCredentialException error) {
                    if (error instanceof GetCredentialCancellationException) call.reject("Passkey-Dialog geschlossen.", "CANCELLED");
                    else if (error instanceof NoCredentialException) call.reject("Kein Passkey gefunden. Melde dich mit deinem Passwort an.");
                    else call.reject("Passkeys sind auf diesem Gerät gerade nicht verfügbar.", "UNAVAILABLE");
                }
            });
    }

    private void resolveCredential(PluginCall call, String json) {
        try {
            call.resolve(new JSObject().put("credential", new JSObject(json)));
        } catch (JSONException error) {
            call.reject("Das Gerät hat keinen gültigen Passkey geliefert.");
        }
    }
}
