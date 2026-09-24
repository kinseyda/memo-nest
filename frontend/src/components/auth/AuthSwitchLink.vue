<script lang="ts">
import { defineComponent } from "vue";
import { RouterLink } from "vue-router";

// Footer cross-link under the auth forms ("No account? Create one",
// "Already have an account? Sign in"). The secondary variant is the muted,
// text-only link used for less prominent actions (e.g. "Forgot password?").
export default defineComponent({
	name: "AuthSwitchLink",
	components: { RouterLink },
	props: {
		before: { type: String, default: "" },
		linkText: { type: String, required: true },
		routeName: { type: String, required: true },
		secondary: { type: Boolean, default: false },
	},
});
</script>

<template>
	<p
		:class="
			secondary
				? 'mt-2 text-center text-sm'
				: 'mt-4 text-center text-sm text-muted-foreground'
		"
	>
		<template v-if="before">
			{{ before }}
			<RouterLink
				class="text-primary hover:underline"
				:to="{ name: routeName }"
			>
				{{ linkText }}
			</RouterLink>
		</template>
		<RouterLink
			v-else
			class="text-muted-foreground hover:text-foreground hover:underline"
			:to="{ name: routeName }"
		>
			{{ linkText }}
		</RouterLink>
	</p>
</template>
