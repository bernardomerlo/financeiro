# Regras de Negócio — Sistema Financeiro (CashFlow)

> **Instrução Permanente para o Agente:**
> Este arquivo é a fonte oficial da verdade sobre as regras de negócio do sistema.
> 1. **Sempre consulte este arquivo** antes de implementar qualquer alteração ou nova funcionalidade.
> 2. **Sempre salve aqui** toda nova informação ou decisão de regra de negócio fornecida pelo usuário.
> 3. **Caso qualquer requisito ou impacto fique ambíguo, pergunte ao usuário** antes de assumir um comportamento.

---

## 1. Navegação e Seleção de Data
- **RN-01 (Data definida pelo clique na tabela):** O modal de lançamento/transações do dia **não deve conter seletores de data** (nem campo `<input type="date">`, nem botões de atalho como `Hoje`, `Amanhã`, `Fim Mês`).
- **RN-02 (Troca de data e abertura do modal):** O usuário escolhe a data clicando diretamente na linha/célula da data desejada na tabela principal. Se quiser operar em outra data, ele fecha o modal e clica na outra data na tabela. Não deve haver botões genéricos de `Simular` e `Lançar` no cabeçalho superior direito da tela.

## 2. Lançamentos e Transações do Dia (Saída, Diário, Entrada)
- **RN-03 (Sem "Definir valor/total do dia"):** Não existe a funcionalidade de "Definir Total do Dia" nem "Somar ao Diário" como um valor único sobrescrito (`daily_override`).
- **RN-04 (Transações individuais um a um):** Todos os lançamentos do dia — inclusive os do tipo **Diário** (`expense_daily`) — são adicionados **um a um como transações individuais** na tabela `transactions`. Cada transação pode ser editada ou excluída individualmente.
- **RN-05 (Propriedades de uma transação do tipo Diário):** Cada transação individual do tipo **Diário** possui **Valor, Descrição e Categoria** (mesmas propriedades de uma Saída à vista, sem opção de parcelamento no cartão de crédito).
- **RN-06 (Comportamento da coluna Diário e Meta Diária):**
  - O valor da coluna **Diário** de um dia é a **soma das transações individuais do tipo Diário** lançadas naquele dia.
  - Em **dias passados ou hoje** sem transações do tipo Diário lançadas, o valor da coluna Diário é `R$ 0,00`.
  - Em **dias futuros** que ainda não possuem nenhuma transação do tipo Diário lançada, o sistema projeta automaticamente o valor da **Meta Diária** (configurada em Configurações) para efeito de projeção de saldo. Assim que o usuário lançar transações do tipo Diário naquele dia futuro, o valor passa a ser a soma das transações lançadas.
  - Os valores históricos importados da planilha original para a coluna Diário são armazenados como transações individuais do tipo `Diário` (`expense_daily`), podendo ser editados ou excluídos normalmente.

## 3. Edição de Transações e Feedback Visual
- **RN-07 (Edição Inline no próprio card clicado):** Ao clicar em **Editar** em uma transação na lista do dia, **o próprio card da transação se transforma inline nos campos editáveis** (Tipo: `Saída` / `Diário` / `Entrada`, Valor, Descrição, Categoria e botões **Salvar** e **Cancelar** ali mesmo), com forte destaque visual indicando que aquele item está em edição.

---

## 4. Regras Gerais do Fluxo de Caixa (Referência)
- **RN-08 (Faixas de Liquidez do Saldo):**
  - `> R$ 3.000`: Excelente (Verde escuro)
  - `R$ 2.000 a R$ 3.000`: Seguro (Verde claro)
  - `R$ 1.500 a R$ 1.999,99`: Atenção (Amarelo)
  - `R$ 1.000 a R$ 1.499,99`: Crítico (Laranja)
  - `< R$ 1.000`: Perigo (Vermelho)
- **RN-09 (Cartão de Crédito):** Aplicável apenas a transações do tipo **Saída** (`expense_fixed`). Compras no cartão respeitam o dia de fechamento e o dia de vencimento configurados (compras até o dia de fechamento caem no vencimento do ciclo atual; após o fechamento, deslocam para o próximo mês).
- **RN-10 (Cadastro e Seleção de Tags / Categorias):** O sistema deve permitir ao usuário cadastrar e remover tags personalizadas (persistidas no banco de dados), além de selecionar ou criar novas tags rapidamente tanto na aprovação de notificações quanto nos modais de lançamento, edição inline e configurações.
- **RN-11 (Integração MacroDroid e Notificações Bancárias / NuPay):**
  - No MacroDroid, a variável Magic Text correta para o corpo/texto da notificação é `{notification}` (e `{not_sub_text}` para texto complementar), e para o horário é `{hour}:{minute}:{second}` (não `{not_text}` nem `{hour_00}:{minute_00}:{second_00}`).
  - O parser deve limpar automaticamente placeholders não expandidos do MacroDroid e suportar notificações de pagamento via NuPay (ex.: `"Pagamento com NuPay aprovado"` / `"R$ 50,42 no débito com NuPay APROVADO em iFood."`), extraindo valor, estabelecimento e sugerindo a tag correspondente.
  - **Filtro Estrito de Transações Efetivadas:** Notificações em que **não houve compra/transação efetivada** — tais como compras negadas/recusadas/canceladas (ex.: `"Compra no crédito negada: Compra de R$ 7,95 NEGADA em ..."`), cupons promocionais, ofertas, cashback e propagandas (ex.: `"Black Friday Shopee com R$20 OFF: Resgate seu cupom..."`), códigos de verificação, lembretes de fatura ou avisos de limite — **devem ser descartadas automaticamente no recebimento e nunca aparecer na aba de Notificações** (nem em Pendentes, nem em Recusadas).
- **RN-12 (Drag-and-Drop de Entrada, Saída e Diário entre Datas e Tipos na Tabela):**
  - Ao arrastar qualquer um dos 3 campos (`Entrada`, `Saída` ou `Diário`) de uma data de origem (`sourceDate`) e soltar em outra data (`targetDate`) e/ou em outra coluna (`Entrada`, `Saída` ou `Diário`):
    - As transações daquele campo na data de origem são movidas para a data de destino e convertidas para o tipo da coluna de destino (`Diário` ↔ `Saída` ↔ `Entrada`), zerando o campo na origem (inclusive mantendo `R$ 0,00` caso a origem seja um dia futuro de `Diário`) e **incrementando (somando)** ao valor já existente na coluna de destino.
    - Também é permitido arrastar entre colunas do **mesmo dia** (ex.: converter o `Diário` de um dia diretamente em `Saída` ou `Entrada`, e vice-versa).

---

## 5. Arquitetura Personal Hub & Módulo Samsung Health
- **RN-13 (Personal Hub Multi-Módulos):**
  - O sistema funciona como um **Personal Hub** modularizado por domínio (`src/core` + `src/modules/{finance,health,bujo}`), com seletor global de módulos no topo (`Hub` • `BuJo` • `Financeiro` • `Saúde`).
  - A rota raiz `/` é o **Personal Hub (Cockpit de Hoje + Visão dos Módulos)**. O módulo **Financeiro** vive em `/financeiro` (com redirecionamentos em `/insights` e `/notificacoes` para `/financeiro/insights` e `/financeiro/notificacoes`), mantendo todas as regras `RN-01` a `RN-12` intactas.
  - O módulo **Samsung Health** (`/saude`) recebe dados do app Android em Kotlin (`bernardomerlo/automacao_samsung_health`) via `POST /api/health/sync` (ou `POST /api/health`).
  - O contrato JSON (`SyncBatchPayload`) recebe `device`, `syncedAt`, `sleeps` e `exercises`, fazendo **upsert idempotente por `uid`** (`ON CONFLICT(uid) DO UPDATE`), preservando `sleepScore` consolidado posteriormente e respeitando `is_manual_override = 1` caso o usuário tenha editado o registro na interface web.
- **RN-14 (Módulo Bullet Journal — `/bujo`):**
  - **Diário (`/bujo` e `/bujo/YYYY-MM-DD`):** Integra automaticamente Sono/Score (`health_sleeps`), Academia & Cardio (`health_exercises`, permitindo override manual `Auto / Sim / Não`), resumo financeiro do dia (`transactions`), toggles rápidos de Vitamina e Leitura, compromissos agendados no `Log Anual`, tarefas pendentes roladas de dias anteriores (com ação de migrar para o dia atual), tarefas + subtarefas e Considerações (`Ontem` herdado automaticamente do dia anterior + `Hoje` em Markdown). A interface do BuJo **não exibe sintaxe/links visuais com colchetes `[[...]]`**; conexões de data e módulo aparecem limpas.
  - **Visão Mensal (`/bujo/mes/YYYY-MM`):** Calendário em grid (Dom–Sáb) com tarefas pendentes e ícones de hábitos, gráficos de Horas de Sono (faixa ideal `7h–10h`) e Nota Sono (`75–100`), tabela consolidada do mês e considerações mensais (`bujo_months`).
  - **Log Anual (`/bujo/anual/YYYY`):** Objetivos Anuais (`source = 'goal'`), Heatmap Anual (verde `>= 75`, vermelho `< 75`) e Log Mensal (Jan–Dez) de compromissos futuros vinculados automaticamente às datas e ao calendário mensal.
- **RN-15 (Dashboards Cruzados — `/financeiro/insights`):**
  - A tela de Dashboards relaciona automaticamente todos os dados cadastrados no Hub (`Financeiro` + `Notificações MacroDroid` + `Samsung Health / Sono e Treinos` + `Bullet Journal / Hábitos e Tarefas` + `Biblioteca`), exibindo o **Radar Cruzado do Hub** na Visão Executiva e a aba dedicada **Hub 360° & Insights Cruzados** (matriz Sono × Gasto, Atividade Física × Descanso/Finanças, perfil por dia da semana e linha do tempo integrada).
- **RN-16 (Módulo Biblioteca — `/biblioteca` e `/biblioteca/[id]`):**
  - Gerencia o acervo (`books`: título, autor, capa, páginas totais, página atual, status `reading | finished | abandoned | to_read`, avaliação, tags, resenha geral) e o diário de sessões (`reading_logs`: `date`, `event_type`, `page_number`, `pages_read_delta`, `notes`).
  - Todo registro de `reading_logs` numa data acende automaticamente o hábito **Leitura** naquele dia no BuJo (`/bujo` Diário, `/bujo/mes` Mensal e `/bujo/anual` Heatmap) e exibe o resumo do livro lido no dia.
- **RN-17 (Módulo Conhecimento — Workspace estilo Obsidian, Pastas Reais, Edição Direta & FTS5):**
  - `/notas` e `/notas/[...slug]` compartilham um workspace persistente em 3 colunas via `src/app/notas/layout.tsx` (`KnowledgeWorkspaceShell`):
    - **Árvore lateral fixa** (colapsável no desktop, gaveta no mobile) exibindo a **hierarquia real de pastas** (`Empresas > SEFAZ > Alpha > Agência Virtual`, `Faculdade > 2026-01`, `Projetos`, `Tecnologias`, `Contatos`, etc.) com contadores, indicador de chamados abertos e criação contextual de notas dentro de qualquer pasta.
    - **Edição Direta no painel central** (`ObsidianNoteEditor`): modo padrão **Direto (Live)** por blocos com checkboxes clicáveis em 1 clique, clique direto no título ou em qualquer trecho para editar in-place (sem alternar Editar/Visualizar), além dos modos **Lado a Lado** e **Markdown**.
    - **Autocomplete `[[` e Colar Imagens**: digitar `[[` abre autocomplete de notas, dias do BuJo (`/bujo/YYYY-MM-DD`) e criação rápida de nova nota; colar (`Ctrl+V`) ou soltar imagens envia via `POST /api/knowledge/upload`, persiste no Turso (`knowledge_assets`) e serve via `/api/knowledge/assets/[id]`.
  - A busca dedicada do módulo consulta `/api/knowledge/search` (protegida por sessão) usando SQLite FTS5 (`notes_fts` com ranking `bm25` e `snippet` destacado) com navegação por teclado (`/` foca, `↑`/`↓`/`Enter`).
  - Notas mantêm conexões bidirecionais gravadas em `bujo_entity_links` (`source_type = 'note'`), exibidas na coluna direita de contexto junto ao **Grafo Local** (sem sintaxe `[[ ]]` visível na leitura).
  - Mídias importadas residem em `public/uploads/knowledge/`; quadros Kanban editáveis e mapas visuais (`.canvas`) são renderizados nativamente; a paleta `Ctrl+K` (`/api/search`) segue unificando notas, livros e BuJo globalmente.
- **RN-18 (Gestão Automática de Chamados — Life Manager Web):**
  - O acompanhamento de chamados (`note_type = 'ticket'`, tipos `CSS`, `BG`, `TK`) utiliza o fluxo automático de 4 estágios (`todo` → `dev` → `hom` → `done`) em `/notas?view=tickets`, no painel inicial de Conhecimento e no cabeçalho de cada chamado.
  - Ao alterar o status com 1 clique ou arrastar no Kanban (`transitionTicketStatusAction` / `applyTicketStatusTransition`), o sistema atualiza `properties.status`, define automaticamente `start` (se vazio) e `end` (quando `done`, limpando ao reabrir), e acrescenta automaticamente `- [YYYY-MM-DD](/bujo/YYYY-MM-DD) - <estágio>` na seção `# History`, sincronizando o backlink com o dia correspondente no BuJo.
  - A aba **Chamados** oferece 5 visões integradas: **Kanban** (drag-and-drop + 1 clique), **Gantt** (barras segmentadas por cor do `# History` e hierarquia `BG → TK`), **Tabela** (fluxo e duração), **Calendário** e **Flow & Métricas** (Lead Time, Cycle Time por estágio e detecção de retrabalho), além do criador rápido **Novo Chamado (`BG` / `TK` / `CSS`)**.
- **RN-19 (Grafo Global & Local estilo Obsidian do Hub — `/notas?view=graph`):**
  - O grafo interativo (`/api/knowledge/graph` + `KnowledgeGraphView`) conecta todo o Hub: **Notas**, **Sistemas**, **Chamados (Abertos/Concluídos)**, **Pessoas**, **Tecnologias**, **Disciplinas**, **Projetos**, **Dias do BuJo**, **Livros da Biblioteca** (via `reading_logs`) e **Tags (`#`)**.
  - O **Grafo Global** oferece grupos coloridos, filtros por camada/grupo/órfãs, busca com destaque, ajuste de física, tema escuro/claro, arrastar nós, zoom/pan e inspetor; o **Grafo Local** (1 ou 2 saltos) aparece fixo na lateral direita de toda nota com botão de expandir para o Grafo Global.
- **RN-20 (Layout Amplo do Personal Hub em Telas Grandes):**
  - A página inicial `/` (`HubOverviewClient`) utiliza largura ampla (`max-w-[1640px]`) e **Bento Grid espaçoso** (faixa Cockpit de Hoje em 4 colunas + módulos distribuídos em grid de 6 colunas no desktop: 3 cards no topo e 2 cards largos abaixo), evitando compressão de 5 módulos em uma linha estreita.
- **RN-21 (Preview Flutuante do Dia com Filtragem por Coluna nas Tabelas Financeiras):**
  - Ao passar o mouse sobre uma célula das tabelas financeiras, o card flutuante `DayTransactionsHoverPreview` ancora-se ao lado da célula sob o cursor (`pointer-events-none`), fecha ao sair da linha (`onMouseLeave` da linha), é suprimido durante drag-and-drop (`RN-12`) e adapta o conteúdo ao escopo da coluna (`DayPreviewScope`):
    - **`Data` (`"all"`):** exibe todos os lançamentos do dia ordenados (`Entrada` → `Saída` → `Diário`), faixa de totais (`Entr`, `Saída`, `Diário`), fallback de ajuste manual e nota do dia (`dailyNote`), se houver.
    - **`Entrada` (`"income"`), `Saída` (`"expense_fixed"`) e `Diário` (`"expense_daily"`):** filtram o preview para exibir **apenas** os lançamentos e valores daquela coluna específica (incluindo fallback manual e `dailyNote` no `Diário`), suprimindo o card quando a coluna não possui movimentação/nota naquele dia (ex.: dias futuros apenas com meta diária padrão).
    - **`Saldo` em `/financeiro` e `Saldo Caixa` em `/financeiro/insights` (`"balance"`):** exibem apenas o resumo da composição numérica do saldo (`Saldo`, `Entr`, `Saída`, `Diário` e `dailyNote` se houver) sem listar os lançamentos individuais, indicando o hover em `Data` para ver tudo.
    - **Colunas diárias da tabela de auditoria em `/financeiro/insights` (`Meta (Dia)`, `Gasto (Dia)`, `Diferença (Dia)`, `Meta Acumulada`, `Gasto Acumulado`, `Saldo Meta`):** filtram o preview para o escopo `Diário` (`"expense_daily"`).

---

## 6. Personal BI 360° (Plano `plano_implementacao_bi.md`, aprovado)
- **RN-22 (Arquitetura BI em 3 camadas):** `/` (Cockpit) exibe resumo compacto (Hub Vitality Score + Top 3 Alertas + semáforo de Saúde dos Dados); `/insights` é a **Central de BI 360°** (rota própria na TopNavbar, não mais redirecionamento); cada módulo mantém seu BI especialista (`/financeiro/insights`, `/saude`, `/bujo/semana|mes|anual`, `/notas`, `/biblioteca`). O `CrossModuleDashboardTab` migra para `/insights`, deixando em `/financeiro/insights` apenas um atalho.
- **RN-23 (Caixa vs Competência):** a planilha `/financeiro` permanece 100% em regime de **Caixa** (`date`), preservando RN-01 a RN-12. Nos Insights, o alternador **Caixa | Competência** usa `purchase_date ?? date`; em Competência, parcelamentos (`installment_group_id`) aparecem integralmente no mês da compra. Lançamentos antigos sem `purchase_date` usam `date` com nota discreta de cobertura.
- **RN-24 (Híbrido MacroDroid × manual):** *Top Merchants* usa `parsed_merchant` com fallback em `description` normalizado (sem sufixo `(n/N)`); *Meio de Pagamento Real* usa `parsed_payment_method` e mapeia manuais `credit_card`→Crédito e `cash`→"À Vista (Manual)"; *Faixa Horária* e *Banco/App* usam **exclusivamente** `mobile_notifications` (`original_timestamp`/`app_name`), nunca `created_at`, sempre com selo de % de cobertura. Microgasto ("efeito goteira") = compra `≤ R$ 40,00`.
- **RN-25 (Sono Principal, noite fragmentada e cochilos):** Sono Principal = maior registro iniciado entre 19h–06h (fallback: maior com `≥ 180 min`). Blocos noturnos com intervalo `≤ 90 min` consolidam em um único Sono Principal (soma `duration_minutes`, `start_time` do primeiro, `end_time` do último). Cochilo = iniciado 06h01–18h59 e `< 180 min`. Regularidade, Social Jetlag, Sleep Score e meta usam só o Sono Principal; "Sono Total 24h" soma cochilos.
- **RN-26 (Defasagem e rigor estatístico):** `health_sleeps.date` é a data de acordar → Treino(D) correlaciona com Sono(D+1). Correlações: `n < 7` não exibe; `7 ≤ n < 14` selo "Sinal Inicial"; `n ≥ 14` completo (Spearman ρ + mediana/IQR). Comparação de grupos exige mínimo 5 dias por bucket (3 para Sinal Inicial).
- **RN-27 (Hub Vitality Score):** 0–100, pesos padrão Finanças 25 / Saúde 25 / BuJo 20 / Biblioteca-Estudos 15 / Conhecimento-Chamados 15 (configuráveis em `settings.bi_vitality_weights`, sempre normalizados a 100). **Dado ausente** (ex.: sem sync) redistribui o peso entre os pilares disponíveis e reduz o Selo de Confiança; **zero comportamental observado** entra no cálculo. Nunca zerar pilar por falta de coleta.
- **RN-28 (Execução, cancelamento e rollover no BuJo):** `bujo_tasks.original_date` + `migration_count` registram rolagens (legado: `original_date = date`). Taxa de Execução = `Concluídas / (Concluídas + Abertas)`, **sem** `cancelled`; Taxa de Descarte = `Canceladas / Total criado` (alerta `> 25%`). KPIs de tarefas-raiz e subtarefas são separados. **Tarefa zumbi** = aberta há `> 7 dias` ou `migration_count ≥ 3`. No legado, não confundir planejamento antecipado (`date > created_at`) com atraso.
- **RN-29 (Chamados: dias úteis, SLA e regressão):** Lead/Cycle Time/SLA/Aging em **Dias Úteis (Seg–Sex)** por padrão, com toggle Dias Corridos. SLA padrão `todo ≤ 3d`, `dev ≤ 5d`, `hom ≤ 7d`, `BG pai dev ≤ 10d`; "chamado esquecido" = sem transição no `# History` **e** sem `updated_at` há `> 7 dias corridos`. **Regressão crítica pós-produção** = reabertura de `done` em data posterior ao `done` (mesmo dia = correção de clique); `hom → dev` é retrabalho comum. Chamados sem `# History` ficam fora de Cycle Time/Eficiência de Fluxo, com aviso de cobertura (ex.: "42 de 50").
- **RN-30 (Biblioteca: ETA, estagnação e metas):** metas (`library_goals`: livros/ano, páginas/dia) são editadas em `/biblioteca`. ETA de livro `reading`: sem log há `> 14 dias` → "Estagnado"; sem `total_pages` → "Sem total de páginas"; ativo → ritmo 30d do livro, fallback (`< 3 sessões` ou `< 7 dias`) média da tag principal, depois média geral.
- **RN-31 (Limiares fixos de alerta):** Rigidez Financeira `(Fixos + Parcelas ativas) / Renda`: verde `≤ 55%`, amarelo `55–70%`, vermelho `> 70%`; drift/anomalia `> +20%` vs média 3M ou base da recorrência; `> 15%` de despesas sem tag; Social Jetlag `> 1h` atenção / `> 1h30` alerta; sync Samsung `> 24h` aviso / `> 36h` crítico; queda de recuperação `> 10 pts` abaixo da média 30d (3+ noites); ACWR `> 1,3` atenção / `> 1,5` risco (só com `≥ 21` dias de histórico; pesos `1.4x` alta intensidade, `1.0x` moderada/força, `0.5x` leve).
- **RN-32 (Contatos, notas e checkboxes):** contatos críticos (stakeholders de sistemas/projetos ativos): amarelo `> 30d`, vermelho `> 60d` sem `lastContact` (vazio = atenção); demais: `> 60d` / `> 90d`. Radar de `- [ ]` ignora `is_archived = 1`, notas `kanban` e blocos de código. Nota órfã = sem link estrutural (`bujo_entity_links` ou refs tipadas), ativa e com `> 7 dias` de criação; `#tag` solta não conta como vínculo.

---

## 7. Módulo Música — 1001 Albums Generator (`plano_implementacao_1001_albums.md`, aprovado)
- **RN-33 (Integração 1001 Albums Generator — `/musica`, Cockpit `/` e Vínculo 1:1 por Dia no `/bujo`):**
  - Sincroniza o projeto público configurado em `settings.music_project_slug` (padrão `bernamusic`, via `GET https://1001albumsgenerator.com/api/v1/projects/:slug`) nas tabelas `music_daily_albums` e `music_sync_logs`, sempre server-side com cache/TTL de 30 min e cooldown de 30s para respeitar o rate limit (~3 req/min), além de endpoint protegido `/api/music/sync` (sessão ou `Bearer ${CRON_SECRET}`).
  - **Vínculo 1:1 com cada dia (`YYYY-MM-DD`):** cada item de `history[]` mapeia deterministicamente por `generatedAt` convertido para `APP_TIMEZONE || "America/Sao_Paulo"`. O `currentAlbum` (que não traz `generatedAt`) preserva sua data original caso o mesmo `album_uuid` já seja o ativo (`is_current = 1`, protegendo projetos pausados e a janela da madrugada `00h–01h59 BRT`); ao ser promovido para `history[]` no dia seguinte, concilia por `UNIQUE(project_slug, album_uuid)` preservando integralmente `local_rating`, `local_review`, `local_did_not_listen` e `listened`.
  - **Rating Híbrido & Link Spotify:** como a API pública v1 do 1001 é somente leitura (`GET`), o sistema permite avaliar (`1–5 ★`), marcar como ouvido/pulado e escrever resenha diretamente no Hub (`/`), no dia do BuJo (`/bujo/YYYY-MM-DD`) e em `/musica` desde o próprio dia, exibindo o botão direto **Ouvir no Spotify** (`https://open.spotify.com/album/:spotifyId` + player embed sob demanda). Quando `remote_rating` oficial chega via sync, passa a exibir o selo **`Sync 1001`**; enquanto existir apenas avaliação local, exibe **`Rascunho local`** com atalho 1-clique **`Enviar no 1001 ↗`** (copiando a resenha).
  - **Integração com BuJo e Preservação do BI 360°:** cada dia em `/bujo/[date]` exibe o card contextual do seu álbum vinculado, `/bujo/mes` exibe indicador musical no calendário e coluna na tabela mensal, `/bujo/anual` adiciona a lente opcional `"music"` no heatmap, e a busca global `Ctrl+K` (`/api/search`) indexa álbuns apontando para o dia correspondente no BuJo — **sem alterar** o conjunto fixo de 4 hábitos (`Academia`, `Cardio`, `Vitamina`, `Leitura`) usado no Vitality Score e em RN-28.
