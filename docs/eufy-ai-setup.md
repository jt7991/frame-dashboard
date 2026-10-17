# Have an AI set up the Eufy camera

Use the Windows setup prompt with an AI that has terminal access on your always-on Windows PC, not just a browser chatbot. The prompt contains no credentials and does not connect anything by itself.

Copy [the Windows setup prompt](../public/setup/eufy-windows.txt) into that AI. No repository or development tools need to be installed beforehand. It checks prerequisites, installs missing tools with approval, clones `main` from `https://github.com/jt7991/frame-dashboard.git` into a new private directory (or helps download GitHub's ZIP), prepares the relay, lets you enter credentials privately and helps test actual live video and door events. Existing checkouts are inspected before any update; GitHub authentication, if required, happens privately.

Use **Copy Windows setup prompt** under **Integrations → See who’s at the door → Let an AI handle setup**. If clipboard access is blocked, the prompt opens and is selected for manual copying. The same text is served at `/setup/eufy-windows.txt` by the updated dashboard. The dashboard feature must already be available; this Windows workflow does not deploy or change the production server.

Never paste passwords, MFA codes, private display links, `.env` contents or SDK session files into an AI chat. Enter them in the Windows relay’s local editor/interactive login prompt yourself. The agent must not change the frame URL, open router ports or configure startup without your approval. The camera remains experimental until a real moving image, physical ring and separate person detection have all been verified.

Technical details and the hardware checklist: [Windows relay setup](eufy-bridge.md).
