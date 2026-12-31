<script setup lang="ts">
// Código de Conduta COMPLETO dentro do app (UX Rafael 16/12): texto embutido
// nos locales (community.conduct, copiado do site i18n — sem rede, sem iframe,
// sem link externo). Aberto por PublicationRulesCard e CommunityView.
import { nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const { t, tm, locale } = useI18n();

const SECTIONS = [
	{ id: "celebrate", icon: "ti-heart" },
	{ id: "notAllowed", icon: "ti-alert-triangle" },
	{ id: "moderation", icon: "ti-flag" },
	{ id: "gameMasters", icon: "ti-users" },
	{ id: "transparency", icon: "ti-eye" },
	{ id: "invitation", icon: "ti-music" },
] as const;

const RTL_LOCALES = new Set(["ar"]);
const TITLE_ID = "coc-dialog-title";

const panelEl = ref<HTMLElement | null>(null);
const scrollEl = ref<HTMLElement | null>(null);
let trigger: HTMLElement | null = null;

function paragraphs(id: string): string[] {
	return (tm(`conduct.sections.${id}.body`) as unknown[]).map((p) =>
		typeof p === "string" ? p : String((p as { loc?: { source?: string } }).loc?.source ?? ""),
	);
}

function focusables(): HTMLElement[] {
	return Array.from(panelEl.value?.querySelectorAll<HTMLElement>("button") ?? []);
}

function goTo(id: string): void {
	const el = panelEl.value?.querySelector<HTMLElement>(`[data-testid="coc-section-${id}"]`);
	el?.scrollIntoView?.({ block: "start" });
}

function onKeydown(e: KeyboardEvent): void {
	if (e.key === "Escape") {
		e.stopPropagation();
		emit("close");
		return;
	}
	if (e.key !== "Tab") return;
	const els = focusables();
	if (els.length === 0) return;
	const first = els[0];
	const last = els[els.length - 1];
	const active = document.activeElement;
	if (e.shiftKey && active === first) {
		e.preventDefault();
		last.focus();
	} else if (!e.shiftKey && active === last) {
		e.preventDefault();
		first.focus();
	}
}

watch(
	() => props.open,
	async (open) => {
		if (open) {
			trigger = document.activeElement as HTMLElement | null;
			await nextTick();
			scrollEl.value?.focus();
		} else {
			// foco devolvido ao gatilho (fechar por Esc/backdrop/Entendi)
			const el = trigger;
			trigger = null;
			await nextTick();
			el?.focus?.();
		}
	},
	{ immediate: true },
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
			:dir="RTL_LOCALES.has(locale) ? 'rtl' : 'ltr'"
			:aria-labelledby="TITLE_ID"
			@keydown="onKeydown"
		>
			<div
				class="coc-dialog__backdrop"
				aria-hidden="true"
				@click="emit('close')"
			/>
			<div
				ref="panelEl"
				class="coc-dialog__panel"
			>
				<h2
					:id="TITLE_ID"
					class="coc-dialog__title"
				>
					<i
						class="ti ti-shield-check"
						aria-hidden="true"
					/>
					{{ t("conduct.title") }}
				</h2>
				<p class="coc-dialog__updated">{{ t("conduct.lastUpdated") }}</p>

				<div
					ref="scrollEl"
					class="coc-dialog__scroll"
					data-testid="coc-scroll"
					tabindex="0"
				>
					<div class="coc-dialog__intro">
						<p>{{ t("conduct.intro") }}</p>
						<blockquote class="coc-dialog__quote">{{ t("conduct.purposeQuote") }}</blockquote>
					</div>

					<nav
						class="coc-dialog__toc"
						data-testid="coc-toc"
						:aria-label="t('conduct.tocLabel')"
					>
						<button
							v-for="s in SECTIONS"
							:key="s.id"
							type="button"
							class="coc-dialog__toc-item"
							@click="goTo(s.id)"
						>
							<i
								:class="`ti ${s.icon}`"
								aria-hidden="true"
							/>
							{{ t(`conduct.sections.${s.id}.title`) }}
						</button>
					</nav>

					<section
						v-for="s in SECTIONS"
						:key="s.id"
						class="coc-dialog__section"
						:data-testid="`coc-section-${s.id}`"
					>
						<h3>
							<i
								:class="`ti ${s.icon}`"
								aria-hidden="true"
							/>
							{{ t(`conduct.sections.${s.id}.title`) }}
						</h3>
						<p
							v-for="(p, i) in paragraphs(s.id)"
							:key="i"
						>
							{{ p }}
						</p>
						<blockquote
							v-if="s.id === 'invitation'"
							class="coc-dialog__quote"
						>
							{{ t("conduct.sections.invitation.quote") }}
						</blockquote>
					</section>
				</div>

				<div class="coc-dialog__actions">
					<button
						type="button"
						class="coc-dialog__btn"
						data-testid="coc-dialog-close"
						@click="emit('close')"
					>
						{{ t("media.publishRules.gotIt") }}
					</button>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.coc-dialog {
	position: fixed;
	inset: 0;
	/* acima do rules-dialog (90) do editor, de onde também é aberto */
	z-index: 100;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 1.5rem;
}

.coc-dialog__backdrop {
	position: absolute;
	inset: 0;
	background: rgb(0 0 0 / 45%);
}

.coc-dialog__panel {
	position: relative;
	z-index: 1;
	display: flex;
	flex-direction: column;
	width: 100%;
	max-width: 44rem;
	max-height: min(90vh, 100%);
	padding: 1.5rem;
	border-radius: var(--ds-radius-lg);
	border: 1px solid var(--ds-color-outline-strong);
	background: var(--ds-color-surface-elevated);
	box-shadow: 0 24px 48px rgb(0 0 0 / 40%);
}

.coc-dialog__title {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	margin: 0;
	color: var(--ds-color-on-surface);
	font-size: 18px;
	font-weight: 600;
}

.coc-dialog__updated {
	margin: 0.25rem 0 0.75rem;
	color: var(--ds-color-on-surface-variant);
	font-size: 12px;
}

.coc-dialog__scroll {
	flex: 1 1 auto;
	min-height: 0;
	overflow-y: auto;
	padding-inline-end: 0.5rem;
	color: var(--ds-color-on-surface-variant);
	font-size: 14px;
	line-height: 1.55;
}

.coc-dialog__scroll p {
	margin: 0 0 0.6rem;
}

.coc-dialog__intro {
	margin-bottom: 1rem;
}

.coc-dialog__quote {
	margin: 0.6rem 0;
	padding-inline-start: 0.75rem;
	border-inline-start: 3px solid var(--ds-color-primary);
	font-style: italic;
}

.coc-dialog__toc {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
	gap: 0.35rem;
	margin-bottom: 1rem;
}

.coc-dialog__toc-item {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.4rem 0.5rem;
	border: 0;
	border-radius: 0.5rem;
	background: transparent;
	color: var(--ds-color-on-surface-variant);
	font-size: 13px;
	text-align: start;
	cursor: pointer;
}

.coc-dialog__toc-item:hover,
.coc-dialog__toc-item:focus-visible {
	background: var(--ds-color-surface-container-high);
	color: var(--ds-color-on-surface);
}

.coc-dialog__section {
	margin-bottom: 1rem;
}

.coc-dialog__section h3 {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	margin: 0 0 0.4rem;
	color: var(--ds-color-on-surface);
	font-size: 15px;
	font-weight: 600;
}

.coc-dialog__actions {
	display: flex;
	justify-content: flex-end;
	margin-top: 1rem;
}

.coc-dialog__btn {
	padding: 0.5rem 0.9rem;
	border-radius: 0.5rem;
	border: 1px solid var(--ds-color-outline-strong);
	background: var(--ds-color-primary);
	color: var(--ds-color-on-primary);
	font-size: 0.9rem;
	cursor: pointer;
}
</style>
