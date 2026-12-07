package de.dhbw.capacitor.embeddedmail;

public interface EmbeddedMailAppearance {
    /** The current mail page background, or null if it should not color native chrome. */
    void onEmbeddedMailBackgroundChanged(Integer color);
}
