# Broadwave support

Broadwave plays and records local TV from your antenna. You can try it without equipment, join a household or set up your own server.

## Try the demo

Choose **Try the demo** in the app. In Live Guide, choose 4.1 Big Buck Bunny to watch. You can explore four sample channels and try a simulated recording. To connect to your own server, open Settings, go to Server and choose **Leave the demo**. You can also [preview the sample channels in your browser](https://wolfebase.github.io/broadwave/#look).

## Join a household

Connect to your home Wi-Fi. Open Broadwave, select **Look for my server**, allow Local Network access and choose your server. Ask the person who set it up for the server address if it doesn't appear. You can also open that address in a browser. A protected server may ask you to pair your device.

## Set up a server

One person in the house connects an antenna to a network tuner such as HDHomeRun and runs Broadwave on an always-on computer. [Choose your computer for setup instructions](https://wolfebase.github.io/broadwave/#server).

1. Run the server. On a Linux computer with Docker:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/wolfebase/broadwave/main/scripts/install.sh | bash
   ```

   Run the same command again to update. Unraid: add the Broadwave template and leave PUID at 99 and PGID at 100. Docker Desktop on a Mac or Windows PC: publish port 8477 and set `HDHR_HOST` to the tuner's address. [Install](https://wolfebase.github.io/broadwave/docs/install.html) has every way, and [Set up a server](https://wolfebase.github.io/broadwave/docs/server.html) walks through it.
2. Open `http://<server>:8477` and follow setup. It finds an HDHomeRun on your network by itself. When none appears, enter the tuner's address.
3. Choose **Watch**. Open a channel in the guide, then try that same channel on a second device.

## Getting the apps

- **Web app, now, on every device.** Open `http://<server>:8477` in any browser: phone, tablet, computer, or a TV's browser. Live TV, the guide, recordings, and multiview all work. On a phone, add it to the home screen.
- **iPhone, iPad, and Apple TV apps: public beta on [TestFlight](https://testflight.apple.com/join/893B2HRj).** On the same network they find the server on their own, or you type its address.

## Away from home

1. **Sign in with Cloudflare** (best). In Settings › Devices and away from home, choose Sign in with Cloudflare. You need a free Cloudflare account with a domain on it. The server gets its own address, such as `tv.example.com`, and only devices you pair or invite can open it. Then use Invite someone to send family a code.
2. **Tailscale** (no domain needed). Install Tailscale on the server and on each phone or computer, then open the server's Tailscale address with port 8477.

Never forward port 8477 on your router. [Away from home](https://wolfebase.github.io/broadwave/docs/remote.html) has the steps.

## Common questions

- **The app doesn't find my server.** Make sure the phone or Apple TV is on the same network, and that Local Network access is on (Settings > Privacy & Security > Local Network > Broadwave). Or enter the server's address.
- **Some channels have no guide.** Broadwave reads listings from your tuner's guide, from the broadcast itself, and from any guide source you add in Settings > Guide.
- **Every page asks for a code, and no admin device is left.** Restart the server once with `BROADWAVE_RESET_SIGNIN=1`, pair a device, then remove the setting.

## Picture and sound

When comparing two rooms, use the same channel and check that Whole-Home Sync is on in both. Try the built-in TV speakers for a comparison. AirPlay, receivers and soundbars can add their own delay. If you hear pops or the picture stops, note the time, channel, app version and audio output. Include these details when requesting support.

## Contact

Open an issue at https://github.com/wolfebase/broadwave/issues or email twolfekc@gmail.com.

Download a support bundle from Settings › About, or at `http://<server>:8477/api/v1/support`.
