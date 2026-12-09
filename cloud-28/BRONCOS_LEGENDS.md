# Broncos Legends on the third portrait TV

The existing `/staging/tv3.html?rotate=ccw` receiver accepts the same `screens/third` Broncos Legends assignments as the wing TVs. Random, individual, and custom playback reuse the 50 published original posters and approved player at the existing left-right GitHub Pages origin. The outer Onn stage retains its existing rotation and fit; the posters retain complete-image fit.

Changing the selected legend, duration, custom pool, or assignment timestamp updates the player even when the assignment type stays the same. Identical Firebase snapshots do not restart playback. The receiver remains read-only and returns to the original 28-board rotation when assigned `type: rotation`.

`node cloud-28/tests/tv3-broncos-legends.mjs` verifies the classic receiver protocol without network calls. The main-branch workflow waits for the existing Cloudflare deployment and uses mocked Firebase to exercise actual poster loading, CCW geometry, all three modes, and return to rotation. Physical TV playback still needs an on-device check.
