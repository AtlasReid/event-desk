# Event Desk

[Open Event Desk](https://eventdesk.atlasreid.com/) to run slides, a panel, an agenda, timers and venue announcements from a presenter window.

## Present an event

1. Prepare your scenes on the controller. Choose **Load example** to explore a fictional event with speakers, breakout rooms and sponsors.
2. Choose **Open audience display**. Move the new window to the presentation screen and select **Full screen**.
3. Select a scene on the controller to show it to the audience. Use **Display branding** and **Display theme** to set the appearance for your event.

The two windows communicate locally in the same browser profile on one computer. Event details, uploaded images and live control messages stay in that browser. Each controller address includes a session ID. Bookmark it to reopen the event in the same browser profile.

Apply any edits in the scene editor, then use **Save event** to download a portable JSON file with the event content, photos, logos, theme and timer positions. Use **Load event** to restore it on another computer or to bring an event across from a local copy. Restored timers open paused.

## Hosting

GitHub Pages serves the root of `main`. The app uses static HTML, CSS, JavaScript and local example images, with no build step. To run a local copy, start a static web server at the repository root and open `index.html`.
