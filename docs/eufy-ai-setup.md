# Have an AI set up the Eufy camera

Use an AI with terminal access, not just a browser chatbot. There are two copyable prompts because the dashboard and the Windows camera relay run on different machines. Neither prompt contains credentials or connects anything by itself.

1. **On the machine with this project:** copy [the deployment prompt](../public/setup/eufy-deploy.txt) into your coding AI. It checks the current source, deployment, HTTPS and database safety, then asks for approval before production changes. If this exact version is already deployed, it should verify that and skip redeployment.
2. **On the always-on Windows PC:** copy [the Windows setup prompt](../public/setup/eufy-windows.txt) into an AI that can run commands on that PC. No repository or development tools need to be installed beforehand. It checks prerequisites, installs missing tools with approval, clones `main` from `https://github.com/jt7991/frame-dashboard.git` into a new private directory (or helps download GitHub's ZIP), prepares the relay, lets you enter credentials privately and helps test actual live video and door events. Existing checkouts are inspected before any update; GitHub authentication, if required, happens privately.

Once the updated editor is available, both prompts have **Copy** buttons under **Integrations → See who’s at the door → Let an AI handle setup**. If clipboard access is blocked, the prompt opens and is selected for manual copying. The text files are also served at `/setup/eufy-deploy.txt` and `/setup/eufy-windows.txt` by the updated dashboard.

Never paste passwords, MFA codes, private display links, `.env` contents or SDK session files into an AI chat. Enter them in the Windows relay’s local editor/interactive login prompt yourself. The agent must not change the frame URL, open router ports or configure startup without your approval. The camera remains experimental until a real moving image, physical ring and separate person detection have all been verified.

Technical details and the hardware checklist: [Windows relay setup](eufy-bridge.md).
