package de.dhbw.capacitor.embeddedmail;

import java.net.URI;
import java.util.Locale;
import java.util.Set;

final class MailHistory {
    private MailHistory() {}

    // Only go back within the mailbox. Crossing a login redirect can resubmit
    // a form or loop through the identity provider instead of leaving Mail.
    static boolean canReturn(String current, String previous, Set<String> hosts) {
        if (current == null || previous == null || current.equals(previous)) return false;
        try {
            URI from = URI.create(current);
            URI to = URI.create(previous);
            return isMailbox(from, hosts) && isMailbox(to, hosts)
                && from.getHost().equalsIgnoreCase(to.getHost());
        } catch (IllegalArgumentException invalidUrl) {
            return false;
        }
    }

    private static boolean isMailbox(URI url, Set<String> hosts) {
        if (!"https".equalsIgnoreCase(url.getScheme()) || url.getHost() == null
                || (url.getPort() != -1 && url.getPort() != 443)
                || !hosts.contains(url.getHost().toLowerCase(Locale.ROOT))) return false;
        String path = url.getPath().toLowerCase(Locale.ROOT);
        return !path.startsWith("/owa/auth") && !path.startsWith("/accounts/login")
            && !path.startsWith("/shibboleth.sso") && !path.startsWith("/login")
            && !path.startsWith("/logout") && !path.startsWith("/owa/logoff")
            && !url.getHost().startsWith("login.") && !url.getHost().startsWith("saml.");
    }
}
