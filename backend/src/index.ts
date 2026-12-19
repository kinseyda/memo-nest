import { createApp } from "./app.js";
import { seedDemoUser } from "./auth.js";

// Journal files are private to the backend process.
process.umask(0o077);

const port = Number(process.env.PORT ?? 3000);
createApp().listen(port, async () => {
	console.log(`MemoNest backend listening on http://localhost:${port}`);
	if (process.env.SEED_DEMO_USER !== "0") {
		try {
			const userId = await seedDemoUser();
			console.log(
				userId
					? `[auth] Demo user ready (user: ${process.env.SUPERTOKENS_DEMO_USERNAME ?? "demo"})`
					: "[auth] Demo user already exists",
			);
		} catch (error) {
			console.warn("[auth] Could not seed demo user:", error);
		}
	}
});
