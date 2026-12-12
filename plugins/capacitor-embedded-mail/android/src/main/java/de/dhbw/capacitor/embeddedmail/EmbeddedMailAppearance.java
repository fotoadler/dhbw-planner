package de.dhbw.capacitor.embeddedmail;

public interface EmbeddedMailAppearance {
    /** The current mail page background, or null if it should not color native chrome. */
    void onEmbeddedMailBackgroundChanged(Integer color);

    default void onEmbeddedMailEdgeChanged(boolean enabled) {}

    /** Height in physical pixels covered by the floating Planner tabs and system navigation. */
    default int getEmbeddedMailBottomOverlayPx() { return 0; }
}
