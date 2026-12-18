<script setup lang="ts">
// Modal in-app do Código de Conduta (SPEC comunidade-coc). Exibe o CÓDIGO COMPLETO
// aqui dentro — o usuário não é mais enviado à página externa. SEM iframe: o site
// bloqueia embed (ERR_BLOCKED_BY_RESPONSE no Electron); o texto vem do i18n (offline).
import { ref, watch, nextTick } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const { t, tm, rt } = useI18n();

const SECTIONS = [
	{ id: "celebrate", icon: "ti-heart" },
	{ id: "notAllowed", icon: "ti-alert-triangle" },
	{ id: "moderation", icon: "ti-flag" },
	{ id: "gameMasters", icon: "ti-users" },
	{ id: "transparency", icon: "ti-eye" },
	{ id: "invitation", icon: "ti-music" },
] as const;

const P = "media.publishRules.conduct";

function paragraphs(id: string): string[] {
	const raw = tm(`${P}.sections.${id}.body`) as unknown;
	return Array.isArray(raw) ? raw.map((m) => rt(m as never)) : [];
}

const bodyEl = ref<HTMLElement | null>(null);
const closeBtn = ref<HTMLButtonElement | null>(null);

function goTo(id: string) {
	const el = document.querySelector<HTMLElement>(`[data-testid="coc-section-${id}"]`);
	el?.scrollIntoView?.({ block: "start", behavior: "smooth" });
	el?.focus?.({ preventScroll: true });
}

// Foco entra no modal ao abrir e o texto sempre começa do topo.
watch(
	() => props.open,
	async (open) => {
		if (!open) return;
		await nextTick();
		bodyEl.value?.scrollTo?.({ top: 0 });
		closeBtn.value?.focus?.();
	},
);
</script>

<template>
	<Teleport to="body">
		<div
			v-if="open"
			class="coc-dialog"
			role="dialog"
			aria-modal="true"
			data-testid="coc-dialog"
			:aria-label="t(`${P}.title`)"
			@keydown.esc="emit('close')"
		>
			<div class="coc-dialog__backdrop" aria-hidden="true" @click="emit('close')" />
			<div class="coc-dialog__panel">
				<header class="coc-dialog__header">
					<h2 class="coc-dialog__title">
						<i class="ti ti-shield-check" aria-hidden="true" />
						{{ t(`${P}.title`) }}
					</h2>
					<p class="coc-dialog__version">{{ t(`${P}.lastUpdated`) }}</p>
				</header>

				<div ref="bodyEl" class="coc-dialog__body" data-testid="coc-dialog-body">
					<p class="coc-dialog__intro" data-testid="coc-dialog-summary">
						{{ t(`${P}.intro`) }}
					</p>
					<blockquote class="coc-dialog__quote">{{ t(`${P}.purposeQuote`) }}</blockquote>

					<nav class="coc-dialog__toc" data-testid="coc-dialog-toc" :aria-label="t(`${P}.tocLabel`)">
						<button
							v-for="s in SECTIONS"
							:key="s.id"
							type="button"
							class="coc-dialog__toc-btn"
							@click="goTo(s.id)"
						>
							<i :class="['ti', s.icon]" aria-hidden="true" />
							{{ t(`${P}.sections.${s.id}.title`) }}
						</button>
					</nav>

					<section
						v-for="s in SECTIONS"
						:key="s.id"
						class="coc-dialog__section"
						:data-testid="`coc-section-${s.id}`"
						tabindex="-1"
					>
						<h3 class="coc-dialog__section-title">
							<i :class="['ti', s.icon]" aria-hidden="true" />
							{{ t(`${P}.sections.${s.id}.title`) }}
						</h3>
						<p v-for="(para, i) in paragraphs(s.id)" :key="i" class="coc-dialog__para">
							{{ para }}
						</p>
						<blockquote v-if="s.id === 'invitation'" class="coc-dialog__quote">
							{{ t(`${P}.sections.invitation.quote`) }}
						</blockquote>
					</section>
				</div>

				<footer class="coc-dialog__actions">
					<button
						ref="closeBtn"
						type="button"
						class="coc-dialog__btn coc-dialog__btn--primary"
						data-testid="coc-dialog-close"
						@click="emit('close')"
					>
						{{ t("media.publishRules.gotIt") }}
					</button>
				</footer>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.coc-dialog {
	position: fixed;
	inset: 0;
	z-index: 90;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 1.5rem;
}

.coc-dialog__backdrop {
	position: absolute;
	inset: 0;
	background: rgb(0 0 0 / 55%);
}

.coc-dialog__panel {
	position: relative;
	z-index: 1;
	display: flex;
	flex-direction: column;
	width: 100%;
	max-width: 44rem;
	max-height: min(88vh, 52rem);
	border-radius: var(--ds-radius-lg, 0.75rem 0 0.75rem 0);
	border: 1px solid var(--ds-color-outline-strong, rgb(255 255 255 / 8%));
	background: var(--ds-color-surface-elevated, #1e1e1e);
	box-shadow: 0 24px 48px rgb(0 0 0 / 40%);
}

.coc-dialog__header {
	padding: 1.25rem 1.5rem 0.75rem;
	border-bottom: 1px solid var(--ds-color-outline-strong, rgb(255 255 255 / 8%));
}

.coc-dialog__title {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	margin: 0;
	color: var(--ds-color-on-surface);
	font-size: 1.15rem;
	font-weight: 600;
}

.coc-dialog__version {
	margin: 0.25rem 0 0;
	color: var(--ds-color-on-surface-variant);
	font-size: 0.8rem;
}

.coc-dialog__body {
	flex: 1 1 auto;
	min-height: 0;
	overflow-y: auto;
	padding: 1rem 1.5rem;
	color: var(--ds-color-on-surface-variant);
	font-size: 0.92rem;
	line-height: 1.6;
}

.coc-dialog__intro {
	margin: 0 0 0.75rem;
}

.coc-dialog__quote {
	margin: 0.75rem 0;
	padding: 0.5rem 0.9rem;
	border-inline-start: 3px solid var(--ds-color-primary);
	color: var(--ds-color-on-surface);
	font-style: italic;
}

.coc-dialog__toc {
	display: flex;
	flex-wrap: wrap;
	gap: 0.4rem;
	margin: 1rem 0;
}

.coc-dialog__toc-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.35rem 0.7rem;
	border-radius: 999px;
	border: 1px solid var(--ds-border, rgb(255 255 255 / 20%));
	background: var(--ds-glass-fill, rgb(255 255 255 / 8%));
	color: inherit;
	font-size: 0.8rem;
	cursor: pointer;
}

.coc-dialog__section {
	margin-top: 1.25rem;
	outline: none;
}

.coc-dialog__section-title {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	margin: 0 0 0.5rem;
	color: var(--ds-color-on-surface);
	font-size: 1rem;
	font-weight: 600;
}

.coc-dialog__para {
	margin: 0 0 0.6rem;
}

.coc-dialog__actions {
	display: flex;
	justify-content: flex-end;
	padding: 0.9rem 1.5rem 1.1rem;
	border-top: 1px solid var(--ds-color-outline-strong, rgb(255 255 255 / 8%));
}

.coc-dialog__btn {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.5rem 1.1rem;
	border-radius: 0.5rem;
	border: 1px solid var(--ds-border, rgb(255 255 255 / 20%));
	background: var(--ds-glass-fill, rgb(255 255 255 / 8%));
	color: inherit;
	font-size: 0.9rem;
	cursor: pointer;
}

.coc-dialog__btn--primary {
	background: var(--ds-color-primary, rgb(255 255 255 / 20%));
}
</style>
