package de.dhbw.capacitor.embeddedmail;

import java.util.Set;
import org.junit.Test;
import static org.junit.Assert.*;

public class MailHistoryTest {
    private static final Set<String> HOSTS = Set.of("mail.test", "login.test");
    private static final String INBOX = "https://mail.test/owa/#path=/mail";

    @Test public void returnsFromMessageToMailbox() {
        assertTrue(MailHistory.canReturn(INBOX + "/item/42", INBOX, HOSTS));
        assertTrue(MailHistory.canReturn("https://mail.test/?_action=show", "https://mail.test/?_task=mail", HOSTS));
    }

    @Test public void stopsAtLoginAndOriginBoundaries() {
        for (String previous : new String[] {INBOX, "https://mail.test/owa/auth/logon.aspx",
                "https://login.test/oauth", "https://mail.test/accounts/login/", "https://mail.test:8080/",
                "https://mail.test.example.org/", "http://mail.test/", "about:blank", null}) {
            assertFalse(MailHistory.canReturn(INBOX, previous, HOSTS));
        }
        assertFalse(MailHistory.canReturn("https://mail.test/owa/auth/logon.aspx", INBOX, HOSTS));
    }
}
