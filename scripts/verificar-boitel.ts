/**
 * Verifica a cobrança do boitel e o acesso restrito à tela Boitel.
 *
 * O que não pode quebrar: as diárias na mesma convenção do Resultado Lote (o
 * Lote 2 da planilha dá 5837), a diária apurada somando comida + custo
 * operacional + custo boitel, a diária acordada valendo no lugar da apurada, o
 * adicional do lote cobrado por dia com animais, o saldo a receber e a tela
 * Boitel fechada para quem não a tem em `telasRestritas`.
 *
 * Rodar:  npx tsx scripts/verificar-boitel.ts
 */
import {
  menuDoModulo,
  podeAcessar,
  telasRestritasDosModulos,
  telasSelecionaveis,
  type PerfilAcesso,
} from "../src/constants/telas";
import {
  calcularCobrancaBoitel,
  calcularPermanencia,
  estaQuitado,
  formatarMoeda,
  lerValorDigitado,
  modalidadeDoLote,
  valorParaCampo,
  type CustosBoitel,
  type MovimentacaoBoitel,
} from "../src/utils/cobrancaBoitel";
import { custoOperacionalDoLote } from "../src/utils/loteCalcCore";

let falhas = 0;
function checar(nome: string, obtido: unknown, esperado: unknown) {
  const ok = String(obtido) === String(esperado);
  if (!ok) falhas++;
  console.log(`  ${ok ? "ok  " : "FALHA"}  ${nome}${ok ? "" : `  →  obtido ${obtido}, esperado ${esperado}`}`);
}
function perto(nome: string, obtido: number | undefined, esperado: number, casas = 6) {
  checar(nome, obtido?.toFixed(casas), esperado.toFixed(casas));
}

const mov = (evento: "Entrada" | "Saida", data: string, quantidade: number): MovimentacaoBoitel => ({
  evento,
  data,
  quantidade,
});

const custos = (c: Partial<CustosBoitel> = {}): CustosBoitel => ({
  custoOperacional: 0,
  custoBoitel: 0,
  custoAdicionalDia: 0,
  custoBoitelAcordado: 0,
  ...c,
});

console.log("Modalidade do lote");
checar("boitel", modalidadeDoLote("boitel"), "boitel");
checar("próprio", modalidadeDoLote("proprio"), "proprio");
checar("lote antigo, sem o campo, é gado próprio", modalidadeDoLote(undefined), "proprio");
checar("valor desconhecido é gado próprio", modalidadeDoLote("Boitel"), "proprio");

// ── Lote 2 da planilha: 89 entrados, 1 morte, 88 embarcados ──
console.log("\nPermanência (diárias e dias com animais)");
const movsLote2 = [
  mov("Entrada", "2026-03-05", 89),
  mov("Saida", "2026-04-03", 1),
  mov("Saida", "2026-05-10", 88),
];
const lote2 = calcularPermanencia(movsLote2, "2026-12-24");
checar("Lote 2: diárias iguais às do Resultado Lote", lote2.diarias, 5837);
checar("Lote 2: dias com animais", lote2.diasComAnimais, 66);
checar("Lote 2: lote vazio depois do embarque", lote2.animais, 0);
checar(
  "ordem das movimentações não importa",
  calcularPermanencia([...movsLote2].reverse(), "2026-12-24").diarias,
  5837
);

const comSaldo = calcularPermanencia([mov("Entrada", "2026-01-01", 100)], "2026-01-11");
checar("com saldo: conta até hoje, hoje não entra", comSaldo.diarias, 1000);
checar("com saldo: dias com animais", comSaldo.diasComAnimais, 10);
checar("com saldo: animais no lote", comSaldo.animais, 100);
checar("entrada de hoje ainda não gera diária", calcularPermanencia([mov("Entrada", "2026-01-11", 100)], "2026-01-11").diarias, 0);

const duasEntradas = calcularPermanencia(
  [mov("Entrada", "2026-01-01", 60), mov("Entrada", "2026-01-06", 40)],
  "2026-01-11"
);
checar("duas entradas: diárias", duasEntradas.diarias, 60 * 5 + 100 * 5);
checar("duas entradas: dias com animais", duasEntradas.diasComAnimais, 10);

const esvaziou = calcularPermanencia(
  [mov("Entrada", "2026-01-01", 10), mov("Saida", "2026-01-05", 10), mov("Entrada", "2026-01-10", 5)],
  "2026-01-12"
);
checar("lote que esvaziou e voltou: diárias", esvaziou.diarias, 10 * 4 + 5 * 2);
checar("lote que esvaziou e voltou: dias vazios não contam", esvaziou.diasComAnimais, 6);
checar("lote que esvaziou e voltou: animais", esvaziou.animais, 5);

const semMovs = calcularPermanencia([], "2026-01-12");
checar("sem movimentações: zero", `${semMovs.animais}/${semMovs.diarias}/${semMovs.diasComAnimais}`, "0/0/0");
checar(
  "movimentação sem data ou sem quantidade fica fora",
  calcularPermanencia([mov("Entrada", "", 50), mov("Entrada", "2026-01-01", 0), mov("Entrada", "2026-01-02", 10)], "2026-01-12").diarias,
  100
);

// ── Cobrança ──
console.log("\nDiária apurada: comida + custo operacional + custo boitel");
const apurada = calcularCobrancaBoitel(
  movsLote2,
  87590.07,
  custos({ custoOperacional: 2, custoBoitel: 1.5 }),
  0,
  "2026-12-24"
);
perto("comida", apurada.alimentacao, 87590.07, 2);
perto("custo operacional = diárias × R$ 2,00", apurada.operacional, 11674, 2);
perto("custo boitel = diárias × R$ 1,50", apurada.boitel, 8755.5, 2);
perto("diária apurada", apurada.diariaApurada, 108019.57 / 5837);
perto("diária cobrada é a apurada", apurada.diariaCobrada, 108019.57 / 5837);
checar("sem diária acordada", apurada.acordada, false);
perto("valor das diárias", apurada.valorDiarias, 108019.57, 2);
perto("sem adicional", apurada.adicional, 0, 2);
perto("total devido", apurada.total, 108019.57, 2);
perto("saldo sem recebimentos = total", apurada.saldo, 108019.57, 2);

console.log("\nCusto adicional do lote (R$/dia do lote inteiro)");
const comAdicional = calcularCobrancaBoitel(
  movsLote2,
  87590.07,
  custos({ custoOperacional: 2, custoBoitel: 1.5, custoAdicionalDia: 50 }),
  0,
  "2026-12-24"
);
perto("adicional = dias com animais × R$ 50,00", comAdicional.adicional, 3300, 2);
perto("adicional não entra na diária apurada", comAdicional.diariaApurada, 108019.57 / 5837);
perto("total = diárias + adicional", comAdicional.total, 111319.57, 2);

console.log("\nDiária acordada");
const acordada = calcularCobrancaBoitel(
  movsLote2,
  87590.07,
  custos({ custoOperacional: 2, custoBoitel: 1.5, custoAdicionalDia: 50, custoBoitelAcordado: 20 }),
  0,
  "2026-12-24"
);
checar("cobrança pela acordada", acordada.acordada, true);
perto("diária cobrada é a acordada", acordada.diariaCobrada, 20);
perto("diária apurada segue calculada", acordada.diariaApurada, 108019.57 / 5837);
perto("valor das diárias = diárias × R$ 20,00", acordada.valorDiarias, 116740, 2);
perto("adicional soma por fora da acordada", acordada.total, 120040, 2);
checar(
  "acordada zero não vale",
  calcularCobrancaBoitel(movsLote2, 87590.07, custos({ custoBoitelAcordado: 0 }), 0, "2026-12-24").acordada,
  false
);

console.log("\nRecebimentos e saldo");
const parcial = calcularCobrancaBoitel(movsLote2, 87590.07, custos({ custoOperacional: 2, custoBoitel: 1.5 }), 50000, "2026-12-24");
perto("recebimento parcial: recebido", parcial.recebido, 50000, 2);
perto("recebimento parcial: saldo a receber", parcial.saldo, 58019.57, 2);
checar("recebimento parcial: não quitado", estaQuitado(parcial), false);
const total = calcularCobrancaBoitel(movsLote2, 87590.07, custos({ custoOperacional: 2, custoBoitel: 1.5 }), 108019.57, "2026-12-24");
checar("recebimento total: quitado", estaQuitado(total), true);
const aMais = calcularCobrancaBoitel(movsLote2, 87590.07, custos({ custoOperacional: 2, custoBoitel: 1.5 }), 110000, "2026-12-24");
perto("recebido a mais: saldo negativo", aMais.saldo, -1980.43, 2);
checar("recebido a mais: quitado", estaQuitado(aMais), true);
const semCobranca = calcularCobrancaBoitel([], 0, custos({ custoOperacional: 2 }), 0, "2026-12-24");
checar("lote sem nada a cobrar: total zero", semCobranca.total, 0);
checar("lote sem nada a cobrar: diária zero (sem divisão por zero)", semCobranca.diariaApurada, 0);
checar("lote sem nada a cobrar: não aparece como quitado", estaQuitado(semCobranca), false);

console.log("\nCusto operacional do lote × parâmetro da fazenda");
checar("valor do lote vale", custoOperacionalDoLote(3, 2), 3);
checar("zero no lote é valor, não ausência", custoOperacionalDoLote(0, 2), 0);
checar("lote em branco (null) usa o parâmetro", custoOperacionalDoLote(null, 2), 2);
checar("lote antigo (sem o campo) usa o parâmetro", custoOperacionalDoLote(undefined, 2), 2);
checar("texto no lote não vale", custoOperacionalDoLote("3", 2), 2);
checar("negativo no lote não vale", custoOperacionalDoLote(-1, 2), 2);
checar("sem parâmetro: zero", custoOperacionalDoLote(null, NaN), 0);

console.log("\nValores digitados e formatação");
checar("vazio → null", lerValorDigitado(""), null);
checar("só espaços → null", lerValorDigitado("   "), null);
checar("vírgula decimal", lerValorDigitado("2,50"), 2.5);
checar("milhar com ponto", lerValorDigitado("1.234,50"), 1234.5);
checar("ponto decimal (teclado sem vírgula)", lerValorDigitado("2.5"), 2.5);
checar("com R$", lerValorDigitado("R$ 3,00"), 3);
checar("texto → NaN", lerValorDigitado("abc"), NaN);
checar("negativo é lido (a tela recusa)", lerValorDigitado("-1"), -1);
checar("moeda", formatarMoeda(1234.5), "R$ 1.234,50");
checar("moeda: milhão", formatarMoeda(1000000), "R$ 1.000.000,00");
checar("moeda: zero", formatarMoeda(0), "R$ 0,00");
checar("moeda: negativo", formatarMoeda(-12.3), "-R$ 12,30");
checar("moeda: resto de arredondamento não vira -R$ 0,00", formatarMoeda(-0.001), "R$ 0,00");
checar("moeda: valor inválido", formatarMoeda(NaN), "R$ 0,00");
checar("campo: número", valorParaCampo(2.5), "2,50");
checar("campo: zero", valorParaCampo(0), "0,00");
checar("campo: null fica em branco", valorParaCampo(null), "");
checar("campo: ida e volta", lerValorDigitado(valorParaCampo(1234.56)), 1234.56);

// ── Acesso à tela Boitel ──
console.log("\nAcesso restrito à tela Boitel");
const admin: PerfilAcesso = { tipo: "admin" };
const comum: PerfilAcesso = { tipo: "usuario", modulos: ["iconfi"] };
const liberado: PerfilAcesso = { tipo: "usuario", modulos: ["iconfi"], telasRestritas: ["boitel"] };
checar("admin abre", podeAcessar(admin, "boitel"), true);
checar("usuário com todas as telas do módulo não abre", podeAcessar(comum, "boitel"), false);
checar("…mas segue abrindo Lotes", podeAcessar(comum, "lotes"), true);
checar(
  "Boitel na lista comum de telas não libera",
  podeAcessar({ ...comum, telas: ["lotes", "boitel"] }, "boitel"),
  false
);
checar("usuário liberado abre", podeAcessar(liberado, "boitel"), true);
checar(
  "liberado abre mesmo com lista de telas que não cita o Boitel",
  podeAcessar({ ...liberado, telas: ["home"] }, "boitel"),
  true
);
checar(
  "liberado sem o módulo iConfi não abre",
  podeAcessar({ tipo: "usuario", modulos: ["ifarm"], telasRestritas: ["boitel"] }, "boitel"),
  false
);
checar("telasRestritas null não libera", podeAcessar({ ...comum, telasRestritas: null }, "boitel"), false);
checar("sem perfil não abre", podeAcessar(null, "boitel"), false);
const rotas = (telas: { route: string }[]) => telas.map((t) => t.route);
checar("menu do usuário comum não mostra Boitel", rotas(menuDoModulo(comum, "iconfi")).includes("boitel"), false);
checar("menu do usuário liberado mostra Boitel", rotas(menuDoModulo(liberado, "iconfi")).includes("boitel"), true);
checar("menu do admin mostra Boitel", rotas(menuDoModulo(admin, "iconfi")).includes("boitel"), true);
checar("menu de outro módulo não mostra Boitel", rotas(menuDoModulo(admin, "ifarm")).includes("boitel"), false);
checar("Boitel fora da lista comum de telas", rotas(telasSelecionaveis(["iconfi"])).includes("boitel"), false);
checar("Boitel na lista de acessos restritos do iConfi", rotas(telasRestritasDosModulos(["iconfi"])).join(","), "boitel");
checar("sem o módulo iConfi não há acesso restrito a oferecer", telasRestritasDosModulos(["ifarm"]).length, 0);

console.log(falhas === 0 ? "\nTudo certo." : `\n${falhas} falha(s).`);
if (falhas > 0) process.exit(1);
