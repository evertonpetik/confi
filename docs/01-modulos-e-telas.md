# 01 — Módulos, Navegação e Telas

[← Voltar ao índice](./README.md)

## 1. Os quatro módulos

A seleção de módulo (`src/app/selecao-modulo.tsx`) oferece ao usuário apenas os módulos presentes em `usuarios/{uid}.modulos` (admin vê todos). O drawer (`src/app/(app)/_layout.tsx`) monta o menu a partir do catálogo `src/constants/telas.ts` (`menuDoModulo`), filtrando pelas **telas permitidas** do perfil (`usuarios/{uid}.telas`); uma guarda de rota no mesmo layout redireciona para a primeira tela permitida quem tenta abrir uma rota não liberada.

**Telas restritas** (`restrita: true` no catálogo — hoje só o **Boitel**) não entram em "todas as telas do módulo": abrem apenas para o admin ou para quem tem a rota em `usuarios/{uid}.telasRestritas`, marcada pelo admin no cadastro de usuários (§8.2). O perfil é lido no login — a liberação vale a partir da próxima entrada do usuário.

| Módulo | Rotas do menu | Rotas internas (sem item de menu) |
| --- | --- | --- |
| **iConfi** | home, produtores, lotes, boitel (restrita), leitura, insumos, dietas, roteiros, mapa-trato, tratador, estimativa-peso, analise-lote, resultado-lote, relatorio-historico | — |
| **iFarm** | home-ifarm, animais, movimentacoes, sanidade, consulta-gta, pesagem-lista, processos | pesagem-leitura, pesagem-historico, pesagem-balanca, animal-detalhe, brincos, fechar-processo |
| **Abastecimento** | home-abastecimento, tanques, veiculos, abastecimento, historico-combustivel | — |
| **iAgri** | home-iagri, insumos-lavoura, movimentacoes-lavoura | — |
| **Comuns** | configuracoes, signup (só admin) | — |

Rodapé do drawer: *Trocar Módulo*, *Trocar Fazenda*, *Sair*. O drawer é fixo (280 px) em desktop (≥ 1024 px) e deslizante em telas menores (`DrawerContext` + `Animated`).

## 2. Telas de entrada (fora do módulo)

### `index.tsx` — Login
Formulário e-mail/senha via Firebase Auth (`authService.signIn`). Após autenticar, `AuthContext.loadUserProfile` lê `usuarios/{uid}`. Se a coleção `usuarios` estiver vazia, o primeiro usuário é gravado como `admin` (bootstrap). Usuário autenticado sem documento em `usuarios` fica sem acesso.

### `selecao-fazenda.tsx`
Lista as fazendas permitidas (ordenadas por nome). Admin pode criar uma nova fazenda inline (`addRawDocument(["fazendas"])`). Ao selecionar, chama `setCurrentFazendaId`, que passa a prefixar todas as consultas.

### `selecao-modulo.tsx`
Cards iConfi / iFarm / Abastecimento / iAgri. Com um único módulo disponível, seleciona automaticamente após 300 ms. Sem módulos, exibe aviso para contatar o administrador.

### `(app)/_layout.tsx`
Na primeira abertura de cada fazenda executa `prefetchAllData` (23 coleções + subcoleções de lotes e insumos) para popular o cache offline e grava `@lastSync:{fazendaId}`. Envolve as telas em `WeighingProvider` e `DrawerProvider`.

## 3. Contextos React

| Contexto | Arquivo | Estado gerenciado |
| --- | --- | --- |
| `AuthContext` | `src/contexts/AuthContext.tsx` | `user`, `userProfile` (nome, email, tipo, fazendas[], modulos[]), fazenda e módulo selecionados, lista de fazendas; `signIn/signOut/selectFazenda/clearFazenda/selectModulo/clearModulo`. Persiste seleção em AsyncStorage |
| `ThemeContext` | `src/contexts/ThemeContext.tsx` | `primaryColor` (padrão `#3366FF`) e `logoUrl`. Lê do AsyncStorage e depois de `config/app` da fazenda; gravações sincronizam nos dois |
| `DrawerContext` | `src/contexts/DrawerContext.tsx` | `isOpen`, `open/close/toggle`, `progress` (Animated.Value) do drawer mobile |
| `WeighingContext` | `src/contexts/WeighingContext.tsx` | Sessão de pesagem Bluetooth: dispositivos descobertos/conectados, última leitura de chip e de peso, animal identificado, etapa (`aguardando_chip → lendo_chip → aguardando_peso → lendo_peso → confirmacao → concluida`), configuração (`timeoutLeituraChip` 10 s, `timeoutLeituraPeso` 30 s, `timeoutEstabilizacao` 5 s), erros recentes. Expõe `iniciarDescoberta`, `conectarBalanca`, `conectarRfid`, `iniciarPesagem`, `identificarAnimal`, `confirmarPesagem`, `cancelarPesagem` |

---

## 4. Módulo iConfi — Confinamento

### 4.1 `home.tsx` — Dashboard
Painel principal do confinamento. Lê `lotes` (+ `movimentacoes`, `leituras`, `embarquesAgendados`), `historicoMapaTrato`, `insumos` (+ `compras`, `saidas`, `conferencias`), `parametros`, `roteiros`, `dietas`.

- **KPIs**: lotes ativos, total de animais, entradas, vendas, mortes.
- **Alertas**: insumos com conferência de MS vencida (parâmetro `tempoMS` em dias — só conferências *finalizadas* contam); insumos com estoque baixo (autonomia ≤ `autonomiaMinimaDias`); embarques agendados para hoje. Os dois alertas de insumo valem apenas para os insumos em uso — os que compõem dietas ativas ligadas a roteiros ativos.
- **Relatório de lotes** (tabela com mapa de calor nas colunas de CMS): piquete, lote, dieta, qtde, produtor, categoria, data de entrada, peso de entrada, dias, raça, MO/cab e MS/cab de ontem, CMS %PV ontem, MO/cab e MS/cab previstos, CMS %PV previsto, leitura de cocho de hoje, GMD estimado, peso projetado, GMD real médio, peso real, CMS %PV médio. Linhas com embarque agendado são destacadas. A última linha é a de **totais** (`getTotalValue`): soma na quantidade e média simples nas demais colunas numéricas, calculadas sobre as linhas visíveis — acompanha os filtros de coluna e sai também no PDF. Lote sem valor na coluna ("-") não entra na média.
- **Trocar roteiro de um piquete** (`handleTrocarRoteiro`): move o piquete para outro roteiro, atualizando o array `piquetes` de origem e destino (destino reordenado por `compararPiquetes`).
- **Transferência entre lotes** (`handleTransferirLote`) e **agendamento de embarque** (`AgendarEmbarqueModal`) direto do relatório.
- **Gerar PDF** do relatório (`expo-print`, paisagem 842×595) para compartilhar.

Fórmulas em [02-calculos.md §1 e §6](./02-calculos.md).

### 4.2 `produtores.tsx`
CRUD de produtores (`ProdutorCard`, `ProdutorFormModal`). Busca UF/município na API do IBGE; valida CPF/CNPJ (`utils/validators.ts`). O campo `telefone` é usado pelo copiloto WhatsApp para autorizar produtores.

### 4.3 `lotes.tsx`
CRUD de lotes e suas movimentações. Carrega tabelas auxiliares (`raca`, `categoria`, `compensatorio`, `implante`, `tamanhoCorporal`, `produtores`, `movimentacao`, `piquetes`) e o `historicoMapaTrato` para o financeiro.

- **Lista**: um card compacto por lote (`LoteCard` sobre `CardLista`) — em telas largas (lista ≥ 1080 px) tudo em uma linha (lote e selos | animais | KG inicial/previsto/real | GMD estimado/real | dias | ações); em telas estreitas os indicadores quebram em linhas de até 4. Lote com embarque agendado fica destacado em laranja.
- `LoteFormModal`: número sequencial automático, **modalidade** (*Gado Próprio* / *Boitel* — lote antigo, sem o campo, é gado próprio; o card do lote de boitel leva o selo "Boitel"), raça, categoria, compensatório, implante, tamanho corporal, produtor, GMD estimado, **peso de abate** (meta), **custo operacional** (R$/cab/dia), piquete (só piquetes livres), ativo. Permite criar produtor inline.
  - **Custo operacional**: o lote novo já abre com o parâmetro `custo_operacional` da fazenda preenchido; o valor gravado no lote vale no lugar do parâmetro na Análise de Lote, no Resultado Lote e na cobrança do boitel (`loteCalcCore.ts::custoOperacionalDoLote`). Em branco (`null`), o lote segue o parâmetro; zero é um valor válido.
  - Os demais valores do boitel (custo boitel, adicional, custo boitel acordado e recebimentos) **não** ficam nesta tela: são da tela Boitel (§4.14), de acesso restrito.
- **Movimentações** (`MovimentacaoFormModal`, ícone do carrinho): extrato do lote montado por `utils/loteMovimentacoes.ts` — entradas e saídas em ordem cronológica, com o saldo de animais após cada uma (no mesmo dia a entrada vem antes da saída). Filtros *Todas* (padrão) / *Entradas* / *Saídas*, ordem mais recentes ↔ mais antigas e paginação de 30 em 30. Resumo com quantidade atual e KG previsto hoje.
  - **Lançamento** em tela própria (*Nova Movimentação*): Entrada/Saída com tipo (da tabela `movimentacao`), data, quantidade, peso médio, observação. Saída do tipo transferência pede o lote de destino e gera o par Saída/Entrada (`services/transferenciaLote.ts`).
  - **Saída "Venda"** (embarque para abate) mostra dois campos **opcionais**: *Peso de Carcaça (kg/cab)* — média por cabeça, aceita entre 35 % e 70 % do peso médio — e *Valor da @ (R$)*. A tela mostra o rendimento, as arrobas e o valor por cabeça enquanto se digita, e o extrato exibe a carcaça e o valor informados. São os dados reais usados pelo Resultado Lote (§4.13); em branco, ele estima. Esvaziar o campo na edição (ou trocar o tipo da saída) apaga o valor gravado.
  - **Edição**: movimentação comum tem todos os campos editáveis (não vira transferência na edição). Em **transferência entre lotes** só data, quantidade e peso mudam, e a outra ponta — localizada por `localizarParTransferencia` (lote citado na observação, evento oposto, mesma data/quantidade/peso) — é atualizada junto; a quantidade não pode passar do saldo do lote de origem.
  - **Exclusão** com confirmação; excluir uma transferência exclui também a movimentação correspondente no outro lote.
  - Movimentação (nova ou editada) que zera o saldo de um lote ativo inativa-o e remove o piquete de todos os roteiros. Não há reativação automática ao editar/excluir.
- `TransferenciaLoteModal`: transfere animais entre lotes (`services/transferenciaLote.ts`) gerando Saída na origem e Entrada no destino com tipo "Transferência".
- `AgendarEmbarqueModal`: grava em `lotes/{id}/embarquesAgendados` (data, quantidade, observação, status `agendado`/`cancelado`). Lista os agendamentos pendentes em ordem de data, com **edição** (`atualizarEmbarqueAgendado`) e cancelamento com confirmação; o lançamento fica em tela própria (*Novo Agendamento*), aberta direto quando não há nada agendado. Embarque total previsto para hoje tira o lote do mapa de trato; parcial reduz a quantidade.
- `FaturamentoModal`: lista por dia os kg de MS consumidos e o custo do lote (de `historicoMapaTrato.custoPorLote` / `msPorLote`) e o custo acumulado.
- Inativar lote limpa piquete e o remove dos roteiros; excluir lote exige confirmação e apaga também os custos e recebimentos do boitel do lote (`services/boitel.ts::excluirDadosBoitel`).

### 4.4 `insumos.tsx`
CRUD de insumos (`InsumoCard`, `InsumoFormModal`, `CompraFormModal`, `ConferenciaMSModal`).

- Campos: nome, % matéria seca, `materiaSecaVariavel`, `autonomiaMinimaDias`.
- **Lista**: um card compacto por insumo — em telas largas (lista ≥ 760 px) tudo em uma linha (nome e selos | matéria seca | estoque | preço médio | autonomia | ações); em telas estreitas, duas linhas. Estoque baixo marca o card com borda vermelha e o selo "Estoque baixo".
- **Movimentações** (`CompraFormModal`, ícone do carrinho): extrato do insumo montado por `utils/insumoMovimentacoes.ts` — compras e saídas do trato em ordem cronológica, com o saldo de estoque após cada uma (no mesmo dia a compra vem antes da saída). Filtros *Compras* (padrão) / *Saídas* / *Todas*, ordem mais recentes ↔ mais antigas e paginação de 30 em 30. Resumo com estoque, preço médio ponderado móvel e autonomia.
  - **Compras** (`compras`): data, quantidade (kg), preço/kg, em tela própria de lançamento (*Nova Compra*), que mostra o valor total antes de gravar. Podem ser **editadas** (`updateDocument`, preserva `observacao`) e excluídas (com confirmação).
  - **Saídas** (`saidas`): somente leitura — são geradas pelo mapa de trato / tratador.
- **Conferência de MS** (para insumos com MS variável): dois modos — *Nova Secagem* (tara, peso inicial bruto, repesagens a 60 min e depois 10 min até estabilizar; pode ficar "em andamento") e *Informar %MS* direto. Ao finalizar, a %MS da conferência finalizada mais recente vira `percentualMateriaSeca` do insumo.
- Renomear insumo propaga o nome para `dietas[].insumos[].insumoNome`. Excluir apaga `compras`, `saidas` e `conferencias`.

### 4.5 `dietas.tsx`
CRUD de dietas (`DietaCard`, `DietaFormModal`). Composição por insumo em % na base MS (soma obrigatória = 100 %, tolerância 0,01), %MS da dieta (manual ou automática via toggle *Manter MS*), NDT (0–100), aditivo (tabela `aditivos`). Exibe custo R$/kg MS. Permite criar insumo inline.

### 4.6 `roteiros.tsx`
CRUD de roteiros (`RoteiroCard`, `RoteiroFormModal`): número, dieta (só dietas ativas), lista ordenada de piquetes (define ordem de descarga; oferece apenas piquetes ocupados por lotes ativos), `minTratos`, ativo. Permite criar dieta e insumo inline.

### 4.7 `leitura.tsx` — Leitura de Cocho
Lista lotes ativos com piquete, ordenados por `compararPiquetes` (prefixo "piquete" < "rinc" < "rn", depois número). Para cada lote mostra o CMS vigente e as notas 1–5 (tabela `notaLeitura`, cores verde/laranja/vermelho conforme fator > 1, = 1, < 1).

- Marcar nota grava documento em `lotes/{id}/leituras` e recalcula o CMS a partir da **base do dia** (realizado ou previsto de ontem, conforme `config/app.baseCmsLeitura`), de modo que remarcar não acumula.
- **Ajuste fino** ± 0,01 % (`fator: 0`), **Repetir Previsto** (`fator: 1`, força `cmsNovo = cmsPrevisto de ontem`).
- **Alertas**: CMS realizado de ontem fora de `[cmsPrevisto × menorFator, cmsPrevisto × maiorFator]`.

### 4.8 `mapa-trato.tsx`
Planejamento e execução do trato por roteiro (desktop). Fluxo: escolher vagão → ver roteiros calculados (`buildCalcData`) → `CargaModal` (insumos e água realizados por trato) → `DescargaModal` (kg descarregados por piquete, com CMS realizado e GMD em tempo real). Cada card de roteiro mostra, na própria tela, a **tabela de carga** (insumos × tratos, previsto e realizado, com %MS final) e logo abaixo a **tabela de descarga** (piquetes × tratos) — componente `RoteiroTabelas`; realizado em verde quando dentro de ±5 % do previsto, vermelho fora. O botão **Exportar Imagem** gera um PNG do mapa completo (cabeçalho com fazenda/data/vagão + todos os roteiros com as duas tabelas abertas), via `react-native-view-shot` — no celular abre o compartilhamento, na web faz download (`services/exportarImagem.ts`).

- Salvar carga: grava `insumos/{id}/saidas/{roteiroId}_{data}_{insumoId}` (uma por insumo/roteiro/dia, `setDocument` idempotente), calcula `%MS final`, `custoTotal`, `custoPorLote` (proporcional ao previsto) e grava `historicoMapaTrato/{roteiroId}_{data}`.
- Salvar descarga: calcula `msPorLote` (MO/MS realizados, CMS previsto × realizado, GMD estimado × real pelo modelo energético de [02-calculos §2](./02-calculos.md)) e redistribui `custoPorLote` proporcional ao realizado.
- Exporta/importa **CSV** (ingredientes por dieta e descarga por piquete/trato; match por nome normalizado sem acento).

### 4.9 `tratador.tsx`
Versão mobile em wizard para o operador do vagão: `SELECT_VAGAO → SELECT_ROTEIRO → CARREGAMENTO → DESCARREGAMENTO → CONCLUIDO`, com indicador de tratos (dots) e detecção automática do próximo trato pendente (`detectNextTrato`). Navegação horizontal entre insumos/piquetes, valores pré-preenchidos com o previsto arredondado. Usa exatamente os mesmos cálculos e gravações do mapa de trato.

### 4.10 `estimativa-peso.tsx`
Foto do animal (câmera ou galeria) → estimativa de peso. Dois métodos: **IA visual** (Anthropic, chave em `configuracoesIA` com `descricao = "ANTHROPIC_API_KEY"`; passa raça, categoria, tamanho corporal, peso projetado e GMD como contexto) ou **modelo local TFLite** (offline, se `assets/models/cattle_weight_model.tflite` existir). Resultado: peso, faixa de confiança, escore de condição corporal, observação. Salva em `lotes/{id}/estimativasPeso` ou `estimativasPesoAvulsas`.

### 4.11 `analise-lote.tsx`
Seleciona um lote e consolida `historicoMapaTrato`, `leituras`, `parametros` (custo_operacional — ou o custo operacional do próprio lote, quando informado no cadastro) e `roteiros`. KPIs: custo diária (média, últimos 5 dias, hoje — ponderados por animais-dia), peso por animal (projetado, entrada, real por consumo, meta de abate), dias de confinamento, GMD previsto por consumo. Gráficos: CMS %PV por dia; consumo de MS e custo por animal/dia. Os gráficos ocupam toda a largura do card sem rolagem horizontal: o espaçamento entre pontos/barras e a densidade dos rótulos do eixo X se ajustam à quantidade de dias (estilo painel de BI).

### 4.12 `relatorio-historico.tsx`
Tabela dia × lote (`services/relatorioHistoricoLotes.ts`): quantidade, dieta, CMS %PV, GMD calculado, consumo MS/cab, consumo previsto e realizado de MO/cab, faturamento (custo do dia), evolução de peso acumulada. Filtros por lote e por data (um dia). Exporta **.xlsx** do que está filtrado, no layout da planilha de controle ("Lote N", data `d-mmm`, CMS em %, faturamento em R$, filtro no cabeçalho); data, % e R$ são formato de célula — os valores continuam numéricos para o Power BI.

### 4.13 `resultado-lote.tsx`
Fechamento dos lotes com embarque (saída **Venda** nas movimentações), no modelo da aba "Pesagens" da planilha de controle — uma linha por lote (`services/resultadoLote.ts` + `utils/resultadoLote.ts`, fórmulas em [02 §18](./02-calculos.md)). Lê `lotes` + `movimentacoes`, `historicoMapaTrato` e `parametros` (`custo_operacional`, `perdas_cocho`). O lote com custo operacional próprio no cadastro usa o dele no lugar do parâmetro.
- **Filtros**: lote, produtor, categoria e raça (seleção múltipla), situação (*Encerrado* / *Parcial* — lote que ainda tem animais) e período do embarque (data final de/até).
- **Parâmetros** (painel recolhível, não são gravados): rendimento de carcaça na entrada e no abate (machos / fêmeas) e preço de venda da arroba. Valem para o embarque lançado **sem** peso de carcaça ou sem valor da arroba: o embarque com o dado informado (§4.3) usa o real, e o que não tem é **estimado** pelo rendimento e pelo preço do painel. A tabela (coluna *Carcaça*), o detalhe do lote e o Excel dizem se o dado é informado, estimado ou parte de cada. Receita, lucro e margem só aparecem para o lote com valor da arroba (do embarque ou do painel).
- **Cartões**: consolidado do que está filtrado — animais abatidos, GMD real × GMD pelo consumo, consumo de MS, conversão alimentar, custo da diária e custo da arroba produzida.
- **Tabela** ordenável por qualquer coluna; tocar em um lote abre o detalhe com todos os indicadores (animais, período e peso, consumo e eficiência, custos, carcaça, financeiro e a lista de embarques).
- **Exportar Excel**: .xlsx do que está filtrado, com todos os indicadores (valores numéricos, filtro no cabeçalho).

### 4.14 `boitel.tsx` — Boitel (acesso restrito)
Cobrança e recebimentos dos lotes de modalidade **Boitel** (`services/boitel.ts` + `utils/cobrancaBoitel.ts`, fórmulas em [02 §20](./02-calculos.md)). Tela **restrita** (§1): fica fora do menu de quem não foi liberado, e a própria tela confere `podeAcessar` antes de buscar qualquer dado, porque a guarda de rota do layout só redireciona depois de a tela montar. Lê `lotes` (só os de boitel) + `movimentacoes`, `historicoMapaTrato` (comida), `parametros` (`custo_operacional`) e `boitel` + `recebimentos`.
- **Lista**: um card por lote (`CardLista`) com animais, diárias, diária apurada, total devido, recebido e saldo; selo *Quitado*. Filtro Ativos / Inativos e resumo (total devido, recebido, saldo a receber) do que está filtrado. Os valores vão **até ontem** (mesma convenção de diárias do Resultado Lote).
- **Custos do boitel** (`BoitelCustosModal`): *Custo Boitel* (R$/cab/dia, somado à diária), *Custo Adicional do Lote* (R$/dia do lote inteiro) e *Custo Boitel Acordado* (R$/cab/dia — parcela do custo boitel combinada como diária do boitel; só informação para o dashboard do Power BI, não muda o valor cobrado). O custo operacional aparece só para leitura (vem do cadastro do lote ou do parâmetro da fazenda). Mostra a prévia da cobrança enquanto se digita.
- **Recebimentos** (`RecebimentosModal`): lançamentos com data, valor e observação — parciais ou o saldo inteiro (atalho *Receber o saldo inteiro*) —, com edição e exclusão; mostra total devido, recebido e saldo a receber (ou *recebido a mais*).

---

## 5. Módulo iFarm — Rebanho e Rastreabilidade

### 5.1 `home-ifarm.tsx`
Acesso rápido: Processos, Mangueiro, Rebanho, Movimentações, Sanidade, Consulta GTA, Brincos.

### 5.2 `brincos.tsx`
- **Pedidos de brinco** (`pedidos_brinco`): fábrica, nº do pedido MAPA, SISBOV inicial/final (validados pelo DV), manejo derivado, total calculado, `proximoIndice`. Cada card mostra utilizados, disponíveis, próximo brinco e anulados.
- **Locais** (`locais`): piquetes/baias/currais/pastos com regime (pasto, confinamento, boitel, semi-confinamento) e capacidade; exclusão é lógica (`ativo: false`).

### 5.3 `processos.tsx`
Gestão de GTAs e processos de mangueiro.
- **GTAs**: importação em lote de PDFs (`importarGtas` — extração local no navegador com fallback no servidor; no nativo sempre servidor), revisão dos campos, upload do PDF original ao Storage (`fazendas/{id}/gtas/…`), aviso de divergências entre guias (`conferirLoteDeGtas`), cadastro manual, exclusão (apaga PDF). Só GTAs `ativa` e não vinculadas podem compor novo processo.
- **Processos** (`processos_mangueiro`): nome, tipo (entrada/saída/transferência), GTAs vinculadas, total previsto (soma das GTAs), pedido de brinco (entrada), origem/destino. Status: aberto → em_andamento → concluído / cancelado. Botões *Mangueiro* (→ `pesagem-balanca`) e *Fechar / Ver fechamento* (→ `fechar-processo`).

### 5.4 `pesagem-balanca.tsx` — Mangueiro
Tela central da entrada de animais (2.800 linhas). Conecta balança e leitor RFID (BLE no nativo, Web Serial no navegador), identifica o animal (chip ou número digitado — 6 dígitos = manejo, 15 = SISBOV ou chip) e, para processos de entrada, grava **um animal por toque**:

1. Reserva o próximo brinco do pedido (`BrincoService.reservarBrinco`, transação no nativo).
2. Confere que o chip lido termina com os 4 dígitos do manejo (`chipConfereComManejo`).
3. Operador escolhe faixa etária (botões vindos das GTAs — `faixasDoProcesso`), sexo, raça, categoria, pelagem, regime, local, proprietário (próprio/terceiro) e protocolos sanitários.
4. Cria `bovinos/{sisbov}` com `pesoEntrada`, `dataNascimento` (ponto médio da faixa), `certificacao`, `proprietario`, `metadados` (processo, GTAs, origem, faixa, regime, local).
5. Grava pesagem rápida (`bovinos/{id}/pesagens`) e atualiza `pesoAnterior`.
6. Grava em lote (batch) os eventos `cadastro`, `pesagem`, `movimentacao` e um `sanitario` por produto dos protocolos (carência e próxima dose já calculadas).
7. Grava a ficha sanitária (`bovinos/{id}/eventos_sanitarios`).
8. Incrementa `animaisManejados` do processo (conclui ao atingir o previsto).

Permite **desfazer a última gravação** (estorno dos eventos, inativa o bovino, devolve o brinco, decrementa o processo) e **anular brinco** com motivo (defeito, danificado, perdido, outro). Fora de processo, serve para pesagem avulsa de animal já cadastrado.

### 5.5 `pesagem-lista.tsx` / `pesagem-leitura.tsx` / `pesagem-historico.tsx`
Fluxo de pesagem via `WeighingContext`: lista/busca de animais com status dos dispositivos → leitura em tempo real de chip e peso (animações, estabilização) → confirmação → histórico de pesagens do animal com estatísticas e gráfico de ganho.

### 5.6 `animais.tsx` — Rebanho
Lista de bovinos com busca, filtro por categoria SISBOV (bezerro, novilho, novilha, touros, vacas, bois) e por proprietário (todos/próprios/terceiros — `TarjaProprietario` destaca boitel). Cadastro/edição manual de animal (gera evento `cadastro` com origem `manual`). Atalhos para detalhe e para pesar no mangueiro.

### 5.7 `animal-detalhe.tsx`
Ficha do animal: dados, **GMD entre primeira e última pesagem** com classificação (≥ 1,5 ótimo; ≥ 1,0 bom; ≥ 0,5 regular; abaixo ruim), carência sanitária ativa, **linha do tempo de eventos** (`LinhaDoTempo`, agrupada por instante, sem estornados), eventos sanitários (incluir/excluir), pesagens.

### 5.8 `movimentacoes.tsx`
Histórico geral da fazenda (`eventos` mais recentes, até 300), com filtro por tipo de evento e busca; contagem de animais distintos por tipo.

### 5.9 `sanidade.tsx`
CRUD de **protocolos sanitários** (`protocolos`): nome, descrição, itens (tipo, produto, dose, via, carência em dias, repetir em dias). Desativação lógica (protocolos aplicados continuam referenciados nos eventos).

### 5.10 `consulta-gta.tsx`
Duas abas: **GTA** (código de barras → Cloud Function `consultarGTA`, que consulta o portal do MAPA resolvendo o reCAPTCHA) e **Sintegra** (inscrição estadual → `resolverCaptchaSintegra` + proxy SEFAZ-MS; pode levar ~30 s).

### 5.11 `fechar-processo.tsx`
Resumo do fechamento (`resumirFechamento`): previsto × manejado por faixa etária, pendências que impedem (faltas/excessos por faixa, animais fora das faixas) e avisos (sem peso, sem chip, sem destino, sem GTA, animais de terceiros). Gera o **pacote da certificadora** (`certificadora-{processo}-{data}.zip`: planilha de campo .xlsx + .csv, PDFs das GTAs, resumo.txt) e marca o processo como `concluido`.

---

## 6. Módulo Abastecimento — Combustível

### 6.1 `home-abastecimento.tsx`
Acesso rápido: Abastecer, Tanques, Veículos, Histórico.

### 6.2 `tanques.tsx`
CRUD (`TanqueCard`, `TanqueFormModal`): nome, tipo de combustível, capacidade (L), localização fixo/móvel, nível atual, alerta de nível mínimo, ativo. Barra de nível com percentual e alerta vermelho quando `nivelAtual ≤ alertaNivelMinimo`.

### 6.3 `veiculos.tsx`
CRUD (`VeiculoCard`, `VeiculoFormModal`): nome, placa, tipo (veículo/máquina/equipamento), tipo de marcador (km/horímetro/nenhum), combustível, marcador atual, ativo. Gera **QR Code** (`QRCodeModal`) com payload `{"type":"confi_veiculo","id","nome","tipoMarcador"}` para colar no veículo.

### 6.4 `abastecimento.tsx`
Wizard `SCAN_QR → PHOTO_BOMBA → PHOTO_PAINEL → CONFIRM → SAVED`:
1. Lê QR do veículo (ou seleção manual) e escolhe o tanque.
2. Foto da bomba → OCR (ML Kit) sugere os litros.
3. Foto do painel → OCR sugere km/horímetro; valida que não é menor que o anterior.
4. Confirma e grava `abastecimentos` (com `consumo` calculado), abate os litros do `nivelAtual` do tanque e atualiza `marcadorAtual` do veículo. Marca `criadoOffline` quando sem rede.

### 6.5 `historico-combustivel.tsx`
Lista de abastecimentos com filtros por veículo/tanque/período (`AbastecimentoCard`) e total de litros do filtro.

---

## 7. Módulo iAgri — Lavoura

Primeiro bloco do controle das operações da lavoura: o **estoque de insumos**. As três telas compartilham o hook `useEstoqueLavoura` (duas leituras: `insumosLavoura` e `movimentacoesLavoura`; recarrega ao ganhar foco) e os cálculos puros de `utils/estoqueLavoura.ts` (§19 de [02-calculos.md](./02-calculos.md)). O estoque **nunca é gravado**: é sempre a soma das movimentações.

### 7.1 `home-iagri.tsx` — Estoque
Responde "o que eu tenho e quanto": lista de todos os produtos (`InsumoLavouraCard`) com a foto da embalagem, a situação (em estoque / estoque baixo / sem estoque / negativo) e a quantidade em destaque. Os quatro indicadores do topo (Produtos, Com estoque, Estoque baixo, Sem estoque) também são o filtro de situação; há busca por nome, fabricante ou princípio ativo (sem diferenciar acentos) e chips de categoria. Mostra o valor total em estoque (pelo custo médio) e alerta produtos com saldo negativo. Atalhos **Entrada / Aplicação / Saída** abrem o `LancamentoLavouraModal` na própria tela; tocar na miniatura amplia a foto (`FotoEmbalagemModal`) e tocar no card abre os lançamentos do produto.

### 7.2 `insumos-lavoura.tsx` — Insumos
CRUD (`InsumoLavouraFormModal`): **foto da embalagem** (câmera ou galeria, reduzida a 1280 px antes do envio ao Storage), nome (único), categoria, unidade de controle (L, mL, kg, g, t, sc, un, dose), fabricante, princípio ativo, estoque mínimo e observação. A unidade trava depois do primeiro lançamento. O cadastro é gravado antes da foto: se o upload falhar (sem internet), o insumo fica salvo e a tela avisa. Excluir o insumo apaga em cascata os lançamentos e a foto.

### 7.3 `movimentacoes-lavoura.tsx` — Lançamentos
Extrato de entradas, aplicações e saídas (mais recentes primeiro, 30 por vez), com filtro por produto e por tipo, quantidade com sinal, **estoque após** cada lançamento e edição/exclusão. Com um produto selecionado mostra o card dele com custo médio, valor em estoque, total aplicado e última aplicação. O `LancamentoLavouraModal` muda conforme o tipo:
- **Entrada**: origem (Compra, Saldo inicial, Sobra de aplicação…), fornecedor, nota fiscal e valor unitário (alimenta o custo médio).
- **Aplicação**: talhão (obrigatório), cultura e área — com a área informada mostra a dose por hectare.
- **Saída**: motivo obrigatório (perda, vencimento, devolução, transferência, venda, ajuste…).

Um lançamento novo aceita **vários produtos** (a mesma nota ou a mesma calda), gravados como um documento por produto com o mesmo `lancamentoId`. Talhão, cultura e fornecedor já usados aparecem como sugestões. Baixa maior que o saldo pede confirmação e é permitida — o produto fica com estoque negativo, sinalizado em vermelho.

---

## 8. Telas comuns

### 8.1 `configuracoes.tsx`
- **Base do CMS da leitura**: `realizado` (padrão) ou `previsto` — gravado em `config/app` da fazenda.
- **Tabelas auxiliares** com CRUD genérico (`TabelaAuxiliarFormModal`): Piquetes, Vagão, Nota de Leitura, Parâmetros (`tempoMS`, `custo_operacional`, `perdas_cocho`), Configurações IA (`ANTHROPIC_API_KEY`). As demais tabelas (raça, categoria, GEC…) são populadas pelo **seed** (`seedTabelasAuxiliares`, ignora coleções já preenchidas).
- **Migração multi-tenant** (`migrateToMultiTenant`): copia coleções legadas da raiz para `fazendas/{id}/…` preservando IDs.
- Sincronização offline manual.

A identidade visual (cor e logo) saiu desta tela: é configurada **por fazenda** pelo admin em *Usuários* (§8.2).

### 8.2 `signup.tsx` — Usuários (admin)
- **Fazendas**: criar/excluir e, pelo ícone de gota em cada fazenda, editar a **identidade visual** (`components/IdentidadeVisual.tsx`): cor primária (paleta) e logo (upload para `fazendas/{id}/config/logo.png`), gravadas nos campos `primaryColor`/`logoUrl` do documento `fazendas/{id}`. Cada fazenda tem seu tema — ex.: patrocinadas pela Sol (laranja + logo Sol), vinculadas à Beeftec (vermelho + logo Beeftec), independentes com cor/logo próprias — e todo usuário que acessar a fazenda, em qualquer aparelho, vê esse tema no menu, nas telas e no card da seleção de fazenda. `ThemeContext` aplica o tema da fazenda selecionada (cache local por fazenda em AsyncStorage; `fazendas/{id}/config/app` é lido só como reserva legada); sem fazenda selecionada (login) usa a cor padrão.
- Cria usuários no Firebase Auth via app secundário (não desloga o admin) e grava `usuarios/{uid}` com nome, e-mail, tipo (cliente, gestor, tratador, admin), fazendas[], módulos[] e **telas permitidas**: "Todas dos módulos" (grava `telas: null`) ou "Selecionar telas" com checkboxes agrupados por módulo (+ Configurações). Edita/exclui usuários.
- **Acessos restritos**: para o usuário não admin com o módulo da tela, uma caixa por tela restrita (hoje *Boitel*), gravada em `telasRestritas`. Fica fora da lista de telas comuns — "Todas dos módulos" não a inclui. A lista de usuários mostra os acessos restritos de cada um.

---

## 9. Componentes relevantes

| Componente | Papel |
| --- | --- |
| `CardLista` + hook `useCardLargo` | Card compacto das listas de cadastro (`LoteCard`, `InsumoCard`, `DietaCard`, `RoteiroCard`, `ProdutorCard`, `TanqueCard`, `VeiculoCard`, `AbastecimentoCard`): título, selos, detalhes, indicadores em colunas de largura fixa e botões de ação redondos. A tela mede a largura da lista (`useCardLargo`, padrão 760 px; lotes 1080 px) e passa `largo` ao card: largo = uma linha; estreito = identificação + ações e indicadores em linhas de até 4 |
| `LoteCard` | Exporta `calcularQuantidadeAtual`, `calcularPesoMedio`, `calcularPesoMedioInicial`; mostra qtde, peso projetado, GMD estimado/real, próximo embarque |
| `InsumoCard` | Tipos `Compra`, `Saida`, `ConferenciaMS`, `PesagemMS`, `Insumo`; `calcularEstoque`, `calcularPrecoMedio`, autonomia |
| `CargaModal` / `DescargaModal` | Registro por trato; `DescargaModal` exibe `getCmsRealizado` e `getGmdReal` (via `utils/gmdCalc.ts`) |
| `ConferenciaMSModal` | Secagem passo a passo com cronômetro sugerido (60/10 min) |
| `DietaFormModal` | Composição, MS automática, validação 100 % |
| `LinhaDoTempo` | Timeline de eventos agrupada por instante |
| `TarjaProprietario` | Faixa "terceiro/boitel" nos cards de animal |
| `AgendarEmbarqueModal`, `TransferenciaLoteModal`, `FaturamentoModal` | Operações de lote |
| `BoitelCustosModal`, `RecebimentosModal` | Tela Boitel: custos de cobrança do lote (com prévia) e lançamento de recebimentos |
| `QRCodeModal` | QR do veículo (`react-native-qrcode-svg`) |
| `InsumoLavouraCard` / `FotoEmbalagemModal` | Card do insumo da lavoura (miniatura da embalagem, selo de situação, saldo em destaque; exporta `APARENCIA_SITUACAO`) e a foto em tela cheia |
| `InsumoLavouraFormModal`, `LancamentoLavouraModal`, `BotoesLancamentoLavoura` | Cadastro do insumo com foto; formulário de entrada/aplicação/saída com vários produtos; atalhos de lançamento (exporta `APARENCIA_TIPO_MOVIMENTACAO`) |
| `DatePickerInput(.web)` | Date picker nativo/web |
| `LoadingIndicator` + hook `useProgresso` | Todo indicador de carregamento do app (listas, telas cheias, botões, selects, sincronização offline). Mostra spinner + percentual (0–100 %) calculado por **etapas concluídas**: cada `await` de consulta/serviço conta 1 etapa (`rastrear`/`todas`), sub-consultas por lote/insumo são acrescentadas ao serem descobertas (`adicionarEtapas`) e `concluir()` no `finally` fecha em 100 %. Entre etapas o número anda suavemente até o teto da etapa atual, sem passar da próxima. `fetchMapaTratoData`, `buscarRelatorioHistoricoLotes` e `prefetchAllData` aceitam o rastreador como parâmetro opcional. As telas de seleção de fazenda e de módulo contam como etapas o perfil carregado, a lista pronta e a auto-seleção (`definir`). Na escolha de cor da fazenda o círculo só comporta o spinner, então o percentual ocupa o lugar do nome da cor (`semSpinner`). O único spinner sem percentual é o da espera pela leitura BLE de chip/peso em `pesagem-leitura.tsx`, que depende de uma ação física e não tem etapas mensuráveis |
| `Select`, `MultiSelect`, `Input`, `Button`, `ConfirmDialog`, `DrawerToggleButton`, `drawe-scene-wrapper` | UI base (`Select` aceita `loading` + `progresso`) |

`services/alerta.ts` (`Aviso.alert`) substitui `Alert.alert`, que é vazio no react-native-web, por `window.alert/confirm` no navegador.
