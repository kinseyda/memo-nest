import { createInvite, listInvites, revokeInvite } from "./inviteStore.js";

// Admin-only invite-code tool. It runs where the backend runs so it can read
// the same DATA_DIR; there is no network endpoint for managing codes.
//   Development: npm run invite --workspace backend -- create "for Sam"
//   Production:  docker compose -f docker-compose.prod.yml exec backend node dist/backend/src/inviteCli.js create "for Sam"

function usage(): void {
	console.error(
		[
			"Usage: inviteCli <command>",
			"  create [note]   Create a single-use invite code and print it once",
			"  list            List codes with their status (never the code itself)",
			"  revoke <id>     Delete a code by its id (a unique prefix is enough)",
		].join("\n"),
	);
}

async function main(): Promise<void> {
	const [command, ...args] = process.argv.slice(2);
	switch (command) {
		case "create": {
			const note = args.join(" ").trim();
			const { id, code } = await createInvite(
				note.length > 0 ? note : undefined,
			);
			console.log(`Invite code: ${code}  (id ${id})`);
			console.log("This code works for one sign-up. It is not shown again.");
			return;
		}
		case "list": {
			const invites = await listInvites();
			if (invites.length === 0) {
				console.log("No invite codes.");
				return;
			}
			for (const invite of invites) {
				const status = invite.usedAt
					? `used ${invite.usedAt}${invite.usedByUsername ? ` by ${invite.usedByUsername}` : ""}`
					: "unused";
				const note = invite.note ? `  ${invite.note}` : "";
				console.log(`${invite.id}  ${invite.createdAt}  ${status}${note}`);
			}
			return;
		}
		case "revoke": {
			const id = args[0];
			if (!id) {
				usage();
				process.exitCode = 1;
				return;
			}
			const revoked = await revokeInvite(id);
			console.log(
				revoked ? `Revoked invite ${id}.` : `No invite matches ${id}.`,
			);
			if (!revoked) {
				process.exitCode = 1;
			}
			return;
		}
		default:
			usage();
			process.exitCode = 1;
	}
}

main().catch((error) => {
	console.error(
		`Invite command failed: ${error instanceof Error ? error.message : String(error)}`,
	);
	process.exitCode = 1;
});
