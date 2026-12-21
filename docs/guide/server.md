# Set up a server

One person sets up a server to watch broadcasts at home. If Broadwave already runs in your household, [connect to it](#3-open-the-app).

Want to look around first? Choose **Try the demo** in the app. It plays four sample films with no server. Open Live Guide and choose 4.1 Big Buck Bunny. When you’re ready for your own channels, open Settings, go to Server and choose **Leave the demo**.

## What you need

- **An antenna** and a **network TV tuner**, such as an HDHomeRun. The tuner plugs into the antenna and your router.
- **An always-on computer that runs Docker**: a NAS, a mini PC, an Unraid server, or a computer with Docker Desktop. The server is free.

## 1. Start the server

On a Linux computer with Docker:

```bash
curl -fsSL https://raw.githubusercontent.com/wolfebase/broadwave/main/scripts/install.sh | bash
```

It checks Docker, your time zone, and the port, then starts the server. On Unraid, add the [Broadwave template](install.md#unraid). On a NAS app or Docker Desktop, [Install](install.md) has the steps.

## 2. Open setup

In a browser, open `http://<the computer's address>:8477`. Setup finds the tuner, scans the channels, and fills the guide. [First run](first-run.md) shows each screen.

## 3. Open the app

Join your home Wi-Fi. Choose **Look for my server**, allow Local Network access and pick your server. If it doesn’t show up, type the network address from step 2. Ask the person who set it up for that address or to pair your device if the server needs approval. The address **localhost** only works on the computer running Broadwave.

Every browser in the house can watch too, at the same address. No install needed.

## Next

- [Away from home](remote.md): watch outside the house with Sign in with Cloudflare, or Tailscale.
- [Install](install.md): graphics, time zone, recordings folder, and updates.
- [Common problems](problems.md): when a tuner or the app doesn't show up.
