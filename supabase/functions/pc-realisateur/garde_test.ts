import { corriger, recouvrements } from "./garde.ts";
const egal = (a: unknown, b: unknown, m = "") => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} : ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };

Deno.test("répliques qui se suivent : rien à signaler", () => {
  egal(recouvrements([{ id: 1, debut: 0, finParole: 5000 }, { id: 2, debut: 5350, finParole: 9000 }, { id: 3, debut: 9350, finParole: 12000 }]), []);
});
Deno.test("coupure de parole voulue (950 ms) : tolérée", () => {
  egal(recouvrements([{ id: 1, debut: 0, finParole: 5000 }, { id: 2, debut: 4050, finParole: 9000 }]), []);
});
Deno.test("deux voix en même temps : signalé, avec la durée", () => {
  egal(recouvrements([{ id: 1, debut: 0, finParole: 20000 }, { id: 2, debut: 3000, finParole: 9000 }]), [{ avant: 1, apres: 2, ms: 17000 }]);
});
Deno.test("une longue réplique en recouvre plusieurs", () => {
  const r = recouvrements([{ id: 1, debut: 0, finParole: 30000 }, { id: 2, debut: 2000, finParole: 6000 }, { id: 3, debut: 8000, finParole: 12000 }]);
  egal(r.map((x) => [x.avant, x.apres]), [[1, 2], [1, 3]]);
});
Deno.test("correction : la réplique déplaçable part après la voix d'avant, les suivantes suivent", () => {
  const plan = [{ id: 1, debut: 0, finParole: 20000, deplacable: false }, { id: 2, debut: 3000, finParole: 9000, deplacable: true }, { id: 3, debut: 9350, finParole: 12000, deplacable: true }];
  const c = corriger(plan);
  egal([...c.entries()], [[2, 20350], [3, 26700]]);
  const apres = plan.map((p) => ({ id: p.id, debut: c.get(p.id) ?? p.debut, finParole: (c.get(p.id) ?? p.debut) + (p.finParole - p.debut) }));
  egal(recouvrements(apres), [], "après correction");
});
Deno.test("correction : une réplique déjà commencée ne bouge pas", () => {
  egal([...corriger([{ id: 1, debut: 0, finParole: 20000, deplacable: false }, { id: 2, debut: 3000, finParole: 9000, deplacable: false }]).entries()], []);
});
Deno.test("plannings au hasard : après correction, plus aucun recouvrement entre répliques déplaçables", () => {
  let g = 12345; const alea = () => (g = (g * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let n = 0; n < 500; n++) {
    let t = 0; const plan = [];
    for (let i = 1; i <= 30; i++) { const d = 2000 + Math.round(alea() * 20000); const debut = alea() < 0.25 ? Math.max(0, t - Math.round(alea() * 30000)) : t + 350; plan.push({ id: i, debut, finParole: debut + d, deplacable: true }); t = Math.max(t, debut + d); }
    const c = corriger(plan);
    const apres = plan.map((p) => ({ id: p.id, debut: c.get(p.id) ?? p.debut, finParole: (c.get(p.id) ?? p.debut) + (p.finParole - p.debut) }));
    if (recouvrements(apres).length) throw new Error("recouvrement restant au tirage " + n);
  }
});
