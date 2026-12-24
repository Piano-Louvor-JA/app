// @vitest-environment node
import { describe, expect, it } from "vitest";

// Gate dos 15 idiomas: o texto do CoC é embutido (offline) e precisa ter a
// MESMA forma do site (i18n/<l>.json › conduct): 6 seções, mesma contagem de
// parágrafos por seção que pt-BR, nenhum vazio.
const LOCALES = [
	"pt-BR", "en", "es", "ru", "uk", "fr", "ja", "ko", "zh", "tr", "ar", "hi", "it", "nl", "pl",
] as const;
const SECTIONS = [
	"celebrate", "notAllowed", "moderation", "gameMasters", "transparency", "invitation",
] as const;

async function load(l: string): Promise<any> {
	return (await import(`../${l}.ts`)).default;
}

describe("community › conduct (15 idiomas)", () => {
	it("são 15 idiomas", () => expect(LOCALES).toHaveLength(15));

	for (const l of LOCALES) {
		it(`${l}: estrutura completa e sem strings vazias`, async () => {
			const c = (await load(l)).conduct;
			const base = (await load("pt-BR")).conduct;
			for (const k of ["title", "lastUpdated", "intro", "purposeQuote", "tocLabel"]) {
				expect(typeof c[k], `${l}.${k}`).toBe("string");
				expect(c[k].trim().length, `${l}.${k}`).toBeGreaterThan(0);
			}
			for (const s of SECTIONS) {
				expect(c.sections[s].title.trim().length, `${l}.${s}.title`).toBeGreaterThan(0);
				expect(c.sections[s].body, `${l}.${s}.body`).toHaveLength(
					base.sections[s].body.length,
				);
				for (const p of c.sections[s].body) expect(p.trim().length).toBeGreaterThan(0);
			}
			expect(c.sections.invitation.quote.trim().length).toBeGreaterThan(0);
		});
	}
});
