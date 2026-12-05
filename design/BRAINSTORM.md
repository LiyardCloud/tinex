# Tinex UI — брейншторм (FigCraft-ітерації)

Старт: 2026-11-30. Дошка: `design/tinex.figcraft` (робоча копія `~/Documents/ArtCraft/Agents/FigCraft/tinex/tinex.figcraft`).

## Як працюємо
1. Користувач лишає коменти у FigCraft.
2. Агент править прототип (`prototype/`), додає варіанти, знімає скріни, кладе на дошку як нову ітерацію (I1, I2…) поруч зі старими кадрами, відповідає в треді коменту.
3. Рішення: **ЗАФІКСОВАНО** (йде в тікети) / **ВІДКРИТО** (ще ітеруємо) / **ВІДКИНУТО**.
4. Тікети Kaneo (TNX) оновлюються лише з цього файлу, після фіксації.

Статуси: ✅ зафіксовано · 🔄 відкрито · ❌ відкинуто.

---

## Загальні принципи
- ✅ 30.11 — **Дашборд = віджети.** Кожна секція — окремий компонент-віджет; окремий макет для mobile і desktop. (коментар на desktop dashboard)
- ✅ 30.11 (I2) — Вмикання/вимикання віджетів — **dev-перемикач у коді** (реєстр, флаг `enabled`, списки mobile/desktop), **не налаштування юзера**. Картку в Settings прибрано.

## Dashboard
- 🔄 30.11 — Hero mobile: ближче до проду + Total balance.
  - ❌ I1 hero A/B (Available+Total поруч; Total + смуга) — «гірше ніж було, дивні акценти, текст вилазить».
  - ✅ I2→I3: прод-картка (Available balance, Total balance, Income/Spent з upcoming) — «стало краще».
  - ✅ I3: без «with savings» (просто «Total balance: …») і без тегу валюти справа зверху.
  - ✅ I5: без рядків upcoming під Income / Spent (mobile і desktop — одна картка).
  - ✅ I4→I6: **Runway** справа в hero; I6: верх блоку на лінії з AVAILABLE BALANCE (I5 «по центру суми» замінено), число сіре одним числом («2.9 months»; ≥24 міс. → years). Рахунок: Available (картки + готівка) / середні витрати за 3 повні місяці, без доходу. ⚠️ Скасовує рішення 30.11 «runway лише в Analytics» — на Home лише число, сценарії лишаються в Analytics.
- 🔄 30.11 — Акаунти: не показувати кожен рахунок (мінімум на mobile) → швидкі кнопки на Accounts та інші сторінки з More. I1: віджет Go to.
  - ✅ I2: плитки Go to — лише іконка + назва; підрядок або на всіх, або ніде (обрано: ніде).
- 🔄 30.11 — Recent transactions прибрати з дашборду. Дашборд — оглядовий: баланс, важливі сповіщення / на що звернути увагу, кілька бюджетів біля ліміту, посилання на сторінки. I1: віджети Attention, Budgets, Quick links.
- ✅ 30.11 — Navbar (mobile bottom bar) подобається — лишаємо.
- 🔄 30.11 — Desktop: той самий зміст + інший/додатковий набір секцій; кілька варіантів макету. I1: D1 / D2 / D3.
  - ✅ I2: формат **D3** (main + права панель) найкращий, «два ряди в такому форматі».
  - ✅ I3: **D3b** — 2 ряди, баланс у main-колонці («в цілому цей варіант подобається»). D3a не обрано (неявно).
  - ❌ I2: зелена hero-картка на desktop — погано (усі варіанти I1) → нейтральна смуга / 4 картки.
  - ✅ I3: **зелена прод-картка в D3b подобається більше** за смугу і картки (переглянуто рішення I2). Strip/cards видалено.
  - ✅ I3→I4: заголовок віджета — темніша смуга-хедер усередині картки, **всюди** (mobile + desktop). Екран D3b «в цілому подобається».

## Форма транзакції / переказу
- ✅ 30.11 — Попап в цілому подобається.
- ✅ 30.11 — Account нижче Name.
- ✅ I2 — Прибрати підказки назв; на їх місце — Date / Time. Порядок: Amount → Name → Date/Time → Account → Category.
- 🔄 30.11 — Заполішити (відступи, розміри, вирівнювання).
  - ✅ I2: один стиль заголовків полів (як Name: білі, звичайний регістр; не сірий капс).
  - ✅ I2: вирівнювання на desktop — верх Amount = верх карток Account.
  - ✅ I2: без скролбару; обрізаний рахунок справа — градієнтом; кнопки з відступом знизу = збоку, не перекриваються градієнтом (винесено у футер діалогу).
- 🔄 30.11 — Два однакові перемикачі (Transaction/Transfer + Expense/Income) — дивно. I1 пропозиція: один сегмент `Expense | Income | Transfer`.
- ✅ 30.11 — Кнопки на всю ширину («стало краще»).
- ✅ I3 — **лише Add** (без Cancel; закриття ✕). Inline-форма поза діалогом (напр. /design) показує Cancel поруч.
- ✅ 30.11 — Desktop: ширша форма у 2 колонки («плюс мінус подобається»).
  - ✅ I3: однаковий відступ заголовок→картка в Amount і Account, верх вирівняно (прибрано зайві 4px у рядку рахунків).
  - ✅ I3→I4: ліва частина головна, Account/Category — у темнішій бічній панелі.
  - ✅ I4: верх бічної панелі = верх селектора Expense/Income/Transfer (селектор — перший рядок лівої колонки).
  - ✅ I4: відступ від панелі до Add = 24px, як збоку і знизу.
- 🔄 30.11 — Переказ: ті самі правки, що й транзакція. I4: панель From/To, вирівнювання, 24px до Add.
- ✅ I4 — Переказ desktop: панель From/To, порядок — «подобається».
- 🔄 I5 — Переказ mobile: From → рахунок → сума → To → рахунок → сума → Date/Time → Fee; підписи сум сховано.
  - ✅ I6: без стрілки ↓ на mobile (забирає висоту). На desktop лишилась — уточнити.
- ✅ I4 — Переказ: **завжди два поля** You send і They receive (валюти й суми можуть різнитися). Receive за замовчуванням = send або ринкова конвертація, редагується. Порядок: send → receive → Date/Time → From → To → Fee.
- ✅ I4 — Категорії картками (рамка + фон, як рахунки).
- ✅ I6 — Багато рахунків/категорій: desktop — скролиться **лише бічна панель**, ліва частина й Add стоять (рішення користувача). Історія: I5 (стрес 12/25): зараз desktop — сітки ростуть, тіло форми скролиться вертикально, Add на місці; mobile — рахунки горизонтально, категорії вертикально. Прод: 12 дефолтних категорій витрат → 3 ряди, без скролу. Запропоновано (не зроблено): (а) скрол лише бічної панелі; (б) найчастіші + «More». Чекаю рішення.

---

## Журнал ітерацій
### I0 — 30.11
- Дошка: прод (86 скрінів) + прототип v2 (mobile/desktop) поруч. Коменти користувача: 9 на Home (Dashboard).

### I1 — 30.11 (сторінка «I1 · Dashboard & form»)
Прототип: віджети `components/dashboard/` (registry + widgets), `lib/lab.ts` (перемикачі `?hero=a|b`, `?desk=d1|d2|d3`, `?btn=half|full`), Settings → Dashboard widgets, форма: `add-dialog`, `transaction-form`, `transfer-form`, `form-actions`.
- Dashboard mobile: Balance → Needs attention → Budgets (3 кільця) → Go to (6 плиток). Hero A: Available + Total with savings; Hero B: Total + смуга To spend / Savings.
- Dashboard desktop: D1 hero на всю ширину + 2 колонки; D2 — 3 колонки; D3 — основна (hero, trend, spending) + права панель. Додаткові віджети: Coming up 30 днів, Spending, Accounts, Trend, Savings.
- Форма: один сегмент Expense | Income | Transfer; Amount → Name → Account → Category → Date; сума в плашці; кнопки на всю ширину (half / full); desktop ~900px, 2 колонки, рахунки сіткою.
- Переказ: Amount → From → To; ті самі кнопки; desktop 2 колонки.
- Відомо: на D2 у вузькій колонці сума «Spent» майже впирається в край плитки.
- Коменти на I1: 7 (див. рішення вище, позначки I2).

### I2 — 30.11 (сторінка «I2 · Dashboard & form»)
- Mobile dashboard: прод-hero; Go to без підписів.
- Desktop dashboard: рядкова сітка main + rail; `?desk=d3a|d3b`, `?dhero=strip|cards`.
- Форма: заголовки в одному стилі, Amount із заголовком, Date/Time замість підказок, кнопки у футері діалогу (portal), градієнт на рядку рахунків, без скролбару.
- Settings: картку віджетів прибрано; `hiddenWidgets` з prefs прибрано; `enabled` у реєстрі.
- Відомо: підписи осі графіка Trend трохи обрізані зліва.
- Коменти на I2: 4.

### I3 — 30.11 (сторінка «I3 · Dashboard & form»)
- Hero: без тегу валюти і «with savings».
- Desktop: лише D3b, зелена прод-картка в main; `WidgetCard` — заголовок-хедер у картці (`?whead=card|out`), і на mobile теж.
- Форма: лише Add; вирівняно Amount/Account; бічна панель Account/Category (`?fside=panel|flat`). Перемикачі `?desk`, `?dhero`, `?btn` прибрано.
- Коменти на I3: 6 (хедери всюди ✅, panel ✅ — у чаті).

### I4 — 01.12 (сторінка «I4 · Dashboard & form»)
- Hero: Runway (liquid / 3 міс. витрат).
- Форма: селектор у лівій колонці, панель від його верху; футер діалогу pt-5 → 24px до Add; категорії картками (`?cat=card|plain`).
- Переказ: два поля сум завжди, підказка «Difference» для однієї валюти, ринковий курс/втрата для різних.
- Коменти на I4: 4.

### I5 — 01.12 (сторінка «I5 · Dashboard & form»)
- Hero: без upcoming; Runway по центру суми.
- Переказ mobile: From/To-секції з сумою під рахунком.
- Стрес-тест 12 рахунків / 25 категорій (iter.mjs: `stress:{na,nc}` у спеці, дані відновлюються після кадру).
- Коменти на I5: 3.

### I6 — 01.12 (сторінка «I6 · Dashboard & form»)
- Hero: Runway по верху, число сіре.
- Переказ mobile: без стрілки.
- Desktop-форми: бічна панель `max-h: 100dvh − 12rem`, власний скрол.

### Підсумок — 01.12
- Коментів на I6 немає → Dashboard і форми (expense / income / transfer) погоджено.
- Сторінка «Home (Dashboard)» на дошці оновлена: колонки Proto v2 = I6 (dashboard, add-expense, add-income, add-transfer; mobile + desktop). Знімки: `tmp/figcraft/F.json`.
- Наступне: оновити тікети Kaneo з цього файлу.

### Empty-стани Home — 01.12 (НЕ погоджено, чекає коментів)
- Користувач: додати proto v2 для `empty-no-accounts` і `empty-no-transactions`. Додано на Home (Dashboard), колонки Proto v2, mobile + desktop.
- Замість нульових віджетів (прод: «$0.00» скрізь, «No Accounts», «Transactions 0») — віджет **Get started**, 3 кроки: Add an account → Record your first transaction (кнопки Add transaction / Import statement) → Set a budget (опційно). Виконані — галочка й закреслення, кнопка лише в першого невиконаного.
- Немає рахунків: лише Get started (без hero). Є рахунок, немає транзакцій: hero + Get started (+ Go to на mobile, Accounts у правій колонці desktop).
- Runway ховається, коли немає витрат для розрахунку (було б «∞ months»).
- Фікси: «Spent 0» показувалось як «−0,00»; Add-діалог без рахунків / transfer з одним рахунком більше не падає (повідомлення замість форми).
- Знімки: `tmp/figcraft/E.json` (опція `empty: none|starter` в iter.mjs підміняє дані й відновлює).
- Комент 01.12 «зелена картка завжди, навіть без акаунтів, а також бюджети опціонально» → hero показується в усіх станах (без рахунків — 0 грн); «Set a budget» позначено як опційний (бейдж Optional, пунктирне коло без номера, без кнопки). Runway без витрат схований. Кадри на Home оновлено.

## Landing & What's new — L1 (01.12)
Відповіді користувача: landing — два варіанти short і full, окремою сторінкою ітерації; What's new — діалог, перероблений; прев'ю на landing — живий шматок UI.
- Прод: landing = лого TineX (синій), «Your Personal Finance Manager», Get Started / Sign In, 3 картки фіч; What's new = модалка з іконкою, «Version 1.3.0», 4 рядки з бейджами New/Improved, Got it + View all changes.
- Прототип `/welcome` (без сайдбару/навбару), `?v=short|full`:
  - **short**: заголовок «Know what you can spend. And how long it lasts.», одне речення, прев'ю = справжні віджети (баланс з Runway + Budgets) на демо-даних, неактивні, згасають донизу. Mobile — Create account / Sign in прилиплі внизу; desktop — 2 колонки (текст + кнопки | прев'ю).
  - **full**: шапка (Sign in, Create account), той самий hero (прев'ю лише баланс), 3 секції фіч зі справжніми віджетами (Accounts, Needs attention, Budgets; на desktop зигзаг), 3 картки «ще» (Import CSV/QIF/Trustee PDF, Phone and desktop, Several currencies), фінальний CTA, футер.
  - Тексти лише про те, що є в проді (без «Free», «No ads» — не знаю, чи правда).
- **What's new**: той самий Dialog, що й Add (шит знизу на mobile, по центру на desktop). Заголовок + «Version 2.0 · 1 December 2026», 4 пункти: icon tile + назва + бейдж New/Improved + один рядок «що це дає»; Got it на всю ширину, «All changes →» під ним. `?whatsnew=1` відкриває на будь-якій сторінці. Пункти — про цей rework (Home, один Add, переказ у двох валютах, Runway).
- Дошка: сторінка «L1 · Landing & What's new». Знімки `tmp/figcraft/L1.json`. НЕ погоджено — чекає коментів.
- Коменти L1 (01.12): (1) «прибери з лендингу Runway з картки, а також валюта в доларах» → Runway на landing вимкнено (HeroWidget runway={false}); landing рендериться з PrefsOverride {USD, en-US}, демо-дані: UAH-рахунки/транзакції/бюджети/scheduled переведено в USD, EUR лишився; заголовок «…And where it goes.» замість «…how long it lasts». (2) «вирівняй по горизонталі Create і Sign in» → фінальний CTA: кнопки по центру.

### ✅ Затверджено — 01.12
- Користувач: «окей, затверджую … в цілому цю page затверджено». Затверджено: L1 (landing short + full, What's new), empty-стани, Dashboard і форми (I6).
- Сторінку дошки перейменовано на «Home (Dashboard) · ✅ затверджено 01.12». Proto v2: whats-new (y 0), landing short (y 1004), landing full — новий під-рядок (y 2064); рядки від dashboard і нижче зсунуто на +3037.
- Наступне: Kaneo з цього файлу (чекає згоди), коміт (чекає «так»).

## Transactions — T1 (01.12)
Запит: «на базі затвердженого стилю онови всі екрани, нова сторінка ітерації, менша висота скрінів». Прод (12 кадрів): список з All/Income/Expense, filter-income/expense, empty, filtered-view (картка «Filtered View» з категорією і датами, лише з Analytics), шит Change category, окрема сторінка detail з довгою формою (Type/Category select/Account dropdown/Amount/Fee/Description/Merchant/Date/Notes), detail-account-dropdown, сторінка категорії (тренд 16 тижнів, текстові «Spending insights», бюджет, список із вкладками), її порожній період.
- **Список** (/transactions): пошук за назвою; All / Expenses / Income / Transfers (раніше трансфери не відфільтрувати); чипи Period (All time, This week, This month, Last month, This year) / Account / Category — меню, активний чип підсвічений зі значенням, «Clear». Фільтри з URL (`?kind&cat&acc&period&q`) — «filtered view» тепер просто стан фільтрів, без окремої картки.
- **Дні**: хедер дня (дата + сума дня) **всередині картки** темнішою смугою — як віджети Home (I3/I6). ⚠️ Це суперечить V1 з TNX-27 (дата над карткою); V1 лишився як `?day=out` для порівняння.
- Mobile: під фільтрами рядок In / Out / Net. Desktop: 2fr/1fr — справа Summary (Income, Spent, Net, кількість; рахує по фільтрах) і Spending by category (клік → сторінка категорії). Показ 12 днів + «Show more».
- **Редагування** = той самий діалог, що й Add (TNX-41): «Edit expense/income», перемикач лише Expense/Income, кнопка Delete — іконкою в рядку з Save. Окрему сторінку detail і шит Change category прибрано (категорію міняють у тому ж діалозі). Fee/Merchant/Notes/Description не переносив — у затвердженій формі їх нема. Трансфери поки не редагуються в прототипі.
- **Сторінка категорії** (/transactions/category/:id): назад, іконка + назва; PeriodSwitcher (week/month/quarter/year) керує всім; картка «This <unit>»: сума, ▲▼ % до попереднього, середнє за період, кількість; стовпчики за 12 періодів (вибраний — повним кольором); бюджет категорії (сума з ліміту, смуга, залишок); список без вкладок. Порожній період — EmptyState. Desktop: графік + список зліва, цифри + бюджет справа.
- Порожні стани: немає транзакцій (Add / Import), нічого не знайдено (Clear filters).
- Фікс: `Money` більше не показує «−0,00».
- Скріни обрізані: mobile ≤1500, desktop ≤1100 (`maxH` у iter.mjs). Дошка: «T1 · Transactions». Знімки `tmp/figcraft/T1.json`. НЕ погоджено — чекає коментів.

### T1 · коменти 01.12 (rev2)
- Desktop: прибрано число біля заголовка Transactions — дублювало «N items» у Summary.
- Mobile Summary: замість плоского рядка — та сама картка Summary, що на desktop (шапка, кольорові Income/Spent, Net · N items).
- Сторінка категорії, mobile: перемикач Week/Month/Quarter/Year і рядок ‹ період › — на всю ширину (`PeriodSwitcher fullOnMobile`).
- Графік категорії: bar → лінія з градієнтом у кольорі категорії (стиль Balance), остання точка = вибраний період.
- (rev3) Summary: прибрано «Totals follow the filters»; при активних фільтрах — бейдж «Filtered» праворуч у шапці картки (`WidgetCard action`). Нуль у Income/Spent без кольору; «1 item» в однині. Решту T1 користувач схвалив 01.12.

### ✅ Transactions затверджено — 01.12
- Сторінку дошки «Transactions» перейменовано на «Transactions · ✅ затверджено 01.12». Старі proto v2 кадри (TNX-27, «A = B here») замінено на T1.
- Рядки: list, filter-expense ← expense, empty, filtered-view ← filtered, detail ← edit (діалог замість окремої сторінки), category, category-empty-period ← category-empty. Нові рядки внизу: category-menu, no-results.
- Без пари в прототипі: filter-income (той самий екран, що expense), change-category-sheet, detail-account-dropdown, category-expense, category-change-category — замінено діалогом Edit.
- Сторінка ітерації T1 лишається як історія.

## Accounts A1 — 01.12
Рішення користувача (питання 01.12):
- Редагування = діалог Edit (той самий, що Add account). Картку «Account settings», шит типу і «Mark saving» зі сторінки рахунку прибрано.
- Тип + прапорець: типи як у проді (Bank, Cash, Credit card, Investment, Other) + окремий перемикач Savings («не в available»). Модель прототипу змінено: `saving`, `isDefault`, `archived` (seed v5).
- Видалення з історією: Archive (ховає зі списків, пікерів і балансу, історія лишається, можна Restore) або Delete разом з усіма транзакціями й переказами після введення назви. Прод зараз лишає транзакції без рахунку (`AccountRepository.delete` видаляє лише сам документ) — це баг прод-коду.
- Default account лишається: перемикач у діалозі, бейдж у списку й на сторінці; Add бере його першим.

Що на екранах:
- Список: Total (Available / Savings & investments), дві групи з сумою в шапці, Archived згорнуто внизу. «Manage categories» і «All transactions» з прод-списку прибрано. Desktop: rail = Total + графік Total · 90 days.
- Рахунок: hero у кольорі рахунку (баланс, ≈ у базовій валюті, In/Out за місяць, Add transaction / Transfer), Balance · 90 days, History по днях (суми як для цього рахунку). Desktop: rail = графік + Details (read-only).
- Діалог: Name, Type (5 чіпів з іконками), Currency (блок після першої транзакції), Current balance (зі знаком мінус для кредитки; на Edit коригує стартовий баланс), Savings, Default; Delete — іконка зліва від Save.
- Відомо: у сіді Mono Black −18 349 грн (той самий сід, що на затвердженому Home) — на сторінці рахунку hero червоний.

### A1 rev2 — 01.12
- Сторінка рахунку: Edit → лише кнопка-іконка олівця (aria-label «Edit account»).
- Кнопки Add transaction / Transfer з hero прибрано — додавання через + у navbar / Add у сайдбарі.
- Перезнято 14 кадрів (detail, detail-saving, detail-empty, edit, delete, delete-empty, archived-detail × mobile/desktop), коменти 21474836504/505 — відповіді.

### A1 rev3 — 01.12
- Іконки рахунків виглядали круглими: IconTile lg (36px) мав rounded-xl ≈ 17px. Тепер rounded-lg (12px) — квадрат із заокругленими кутами, як решта тайлів. Спільний компонент → змінилось і на Home / Transactions (кадри затверджених сторінок не перезнімались).
- Перезнято всі 24 кадри A1.

### A1 rev4 — 01.12
- Glow навколо іконок рахунків прибрано (користувач: не подобається). Проп `glow` з IconTile видалено повністю → плоский квадрат на всіх сторінках (картки/рядки рахунків, Savings-віджет Home, /design). Panel glow у balance hero лишився.
- Перезнято 24 кадри A1. Кадри затверджених Home/Transactions не перезнімались.

## ✅ Accounts затверджено — 01.12
- A1 rev4 затверджено. Кадри A1 (24) перенесено на сторінку «Accounts · ✅ затверджено 01.12» у колонки Proto v2 mobile/desktop, по рядках прод-екранів; settings-panel і type-selector → один рядок edit (діалог). Нові рядки внизу: detail-saving, delete-empty, archived, archived-detail. Сторінка «A1 · Accounts» лишається як історія ітерації.

## Analytics AN1 — 01.12
Рішення користувача: (1) Presets прибрати — зверху лише PeriodSwitcher (Week/Month/Quarter/Year). (2) Runway: два прогнози — за витратами останніх 3 повних місяців і «якщо вкладатись у бюджети»; плюс окремий графік, як змінювалось число runway (динаміка). (3) Transfers: картка в Analytics + окрема сторінка. (4) Головний графік — витрати за період проти попереднього (баланс лишається на Home / Accounts).
Зроблено (/analytics, /analytics/transfers):
- Summary: Spent + дельта vs попередній період, Income / Net / Saved %.
- «Spending by day|week|month»: стовпці поточного періоду + пунктирна сходинка попереднього (ховається, якщо попереднього періоду нема в даних).
- Усі категорії витрат і джерела доходу з часткою і дельтою; рядок веде на сторінку категорії з тим самим періодом. Без «new» на кожному рядку, коли попередній період порожній; «same» замість ▼0%.
- Runway · today: Current spend (= число на Home: Available / середні витрати 3 повних міс.) і Within budgets (бюджетні категорії обрізаються до ліміту, min(середнє, ліміт)); лінійний прогноз Available до нуля для обох. Runway over time: щотижня, Available на ту дату / витрати 3 повних міс. до неї; пунктир на 3 міс.; починається, коли є 3 повні місяці історії (у сіді — з 1 жовтня).
- FX on transfers: втрата vs ринковий курс з комісіями за період + по валютних парах → View all → /analytics/transfers (Summary: втрата, % від переміщеного, Moved, кількість; By currency pair; історія переказів у звичних денних картках з «x% below market»). Без графіка running loss (кілька конвертацій на місяць = сходинка).
- Прибрано з проду: Presets, Balance Trend з вибором рахунку, Ignored, Transaction summary, нижня панель періоду.
- Сторінка «AN1 · Analytics» на дошці (7 станів × mobile/desktop).

### AN1 rev2 — 01.12
- Коменти: 21474836507 («лінійний графік з градієнтом»), 21474836508 («секція інсайтів між Spending by <time> і Spending by category»).
- Spending by day/week/month → лінія з градієнтом (колір витрат), попередній період — сіра пунктирна, крапка на останній точці.
- Нова картка Insights (mobile+desktop): темп «On pace to spend X» (з ≥7 днів поточного періоду) або «перші N днів» vs ті самі дні; середнє за день для минулих періодів; категорія, що найбільше виросла / впала; найбільша витрата; бюджети дотримано (лише місяць).
- Поточний період тепер порівнюється з тим самим відрізком попереднього (`previousSpan`, «vs same days of November») — 1 грудня було фейкове «−100%» по всіх категоріях.
- Опція на потім: накопичувальна лінія витрат замість денної (денна стрибає на оренді 1-го).

### AN1 rev3 — 01.12
- 21474836509: Runway · today — замість абзацу: дата під кожним числом («until 28 Feb 2027»), під графіком 4 рядки: Available now · Spend based on (Sept – Nov 2026) · Income not counted · Budgets (N capped · +N days / already within). `runwayForecast` повертає `runsOut` і `basis`.
- 21474836510: Runway over time → стовпці по тижнях; зелені від 3 міс., помаранчеві нижче; поточний тиждень яскравий.

### ✅ Analytics затверджено — 01.12
- Затверджено AN1 rev3. Кадри перенесено на сторінку «Analytics · ✅ затверджено 01.12» (колонки Proto v2 mobile x=590 / desktop x=1180); ряди перекладено під висоти кадрів.
- Відповідність прод → v2: week-current → week; month → month; no-data → empty; transfer-analytics(-empty) → transfers(-empty). week (минулий), chart-hidden, preset-expanded, preset-create-modal, date-picker — нотатки «прибрано / замінено PeriodSwitcher». Нові ряди: current (1-й день місяця), year.
- Сторінка «AN1 · Analytics» лишається як історія ітерацій.

### Перезйомка затверджених Home / Transactions — 01.12
- Кадри proto v2 на сторінках «Home · ✅» (9 пар, набір R1 + L1) і «Transactions · ✅» (9 пар, T1) перезнято: квадратні IconTile без glow. Висоти не змінились.
- Заодно фікс: YAxis 44 → 58 у трьох графіках (Home Income vs Spending, графік категорії) — «140 тис.» обрізалось до «ł0 тис.». BalanceChart лишився 44 (yWidth-проп, акаунти затверджено).
- Дані на кадрах тепер на 1.12 (початок місяця: Income 0, Spent = оренда).

### Budgets B1 — 01.12
Рішення користувача: (1) періоди лише Monthly + Weekly (прод: Daily / Weekly / Monthly / Yearly). (2) Один список + зведення за місяць (без перемикача «by period / by category»). (3) Історія — на окремій сторінці бюджету. (4) Темп — маркер «сьогодні» на смузі.
Зроблено (/budgets, /budgets/[id], components/budgets/):
- Список: групи «Monthly · December 2026» і «Weekly · 30 Nov – 6 Dec 2026»; порядок — найгірші зверху (over → ahead of pace → near ≥80 % → ok). Рядок: spent / limit, смуга з маркером сьогодні, «X left · Y/day» або «Ahead of pace · …» (помаранчевий, якщо витрачено > частки періоду + 10 %) або «X over» (червоний).
- Картка «All budgets · December»: залишок місяця, spent of limit, смуга з маркером, Days left / Per day / Status. Тижневі ліміти перераховано на дні місяця.
- Картка «Not budgeted · avg a month»: топ-5 категорій витрат без бюджету за середнім місяцем + Set (відкриває діалог з обраною категорією).
- Діалог New / Edit: сітка категорій (лише ті, що без бюджету), Monthly / Weekly з підказкою, сума + валюта, «You spend ~X a <period> here · Use it». Delete — іконка кошика в діалозі → підтвердження («транзакції лишаються, Home і Runway перестають рахувати ліміт»). Окремих іконок edit/delete на картках нема.
- Сторінка бюджету: hero (this month/week, spent of limit, смуга, Left / Per day / Days left), «Last N months/weeks» — стовпці проти пунктиру ліміту (червоні — перевищення), Kept N of M, середнє; транзакції поточного вікна; rail — історія + посилання на категорію.
- Сторінка категорії: картка Budget тепер та сама смуга/статус і веде на /budgets/<id>.
- Сід v6: bud-2 = Cafes 700 грн weekly.
- Сторінка «B1 · Budgets» на дошці (8 станів × mobile/desktop).

### ✅ Budgets затверджено — 01.12
- Затверджено B1 без правок. Кадри перенесено на сторінку «Budgets · ✅ затверджено 01.12» (Proto v2 mobile x=590 / desktop x=1180), ряди перекладено під висоти кадрів.
- Відповідність прод → v2: by-period → list; empty → empty; create-modal → add; create-category-dropdown → add-filled (сітка замість dropdown); edit-modal → edit. by-category — нотатка «прибрано». Нові ряди: delete, detail-month, detail-week.
- Сторінка «B1 · Budgets» лишається як історія.

### Примітки на затверджених сторінках — 01.12
- Запит користувача: на затверджених сторінках пояснювати порожні клітинки. Додано сірі примітки (24 px): у колонці Proto v2, коли стан прибрано / замінено, і в колонці Current, коли стан новий у v2.
- Home: landing full (новий), fab-speed-dial (прибрано: FAB одразу відкриває Add з табами), add-transfer-account-dropdown (замінено картками рахунків).
- Transactions: filter-income (той самий фільтр типу), change-category-sheet і category-change-category (замінено діалогом Edit), detail-account-dropdown (detail-сторінки нема), category-expense (та сама сторінка категорії), category-menu і no-results (нові).
- Accounts: type-selector (тип у діалозі Edit), detail-saving, delete-empty, archived, archived-detail (нові).
- Analytics і Budgets — примітки вже були.

### Categories C1 — 01.12
Рішення користувача: (1) список — спробувати обидва варіанти: зі статистикою і простий як у проді. (2) Видалення категорії з транзакціями — перенести в іншу. (3) Злиття — «Merge into…» у самій категорії, кнопку Merge duplicates у Settings прибрати. (4) Підкатегорій нема; тегів теж нема (вирішено прибрати).
Зроблено (/categories, components/categories/category-dialog.tsx):
- `?list=stats` (за замовчуванням): Expenses / Income, у рядку середнє за 3 повні місяці (справа), під назвою «Dec: X» і ◎ ліміт бюджету, якщо є; сорт за середнім; тап → сторінка категорії (?from=categories, Back веде назад у Categories).
- `?list=plain`: іконка + назва, A–Z, тап → діалог Edit (прод без іконок edit/delete на картках).
- Desktop: Expenses і Income у дві колонки; «+ Add» у шапці кожної групи і в заголовку сторінки.
- Діалог New / Edit: прев'ю іконки поруч з назвою, Expense / Income (заблоковано, якщо є транзакції), 16 кольорів, 46 іконок, зафарбованих обраним кольором; перевірка дубля назви в межах типу.
- Merge or delete (кошик у діалозі Edit): порожня категорія → просте підтвердження; інакше «Merge X into…» — сітка категорій того ж типу, транзакції і планові платежі переносяться; бюджет переноситься, якщо в цілі бюджету нема, інакше відкидається (про це рядок у діалозі). Дефолтні категорії теж можна видаляти. Системних Transfer In / Out у v2 нема.
- Сторінка категорії: кнопка Edit у шапці.
- Сторінка «C1 · Categories» на дошці (8 станів × mobile/desktop).

## Categories C1 rev2 — 01.12 (4 коменти)
- Список: лише plain-варіант (stats і `categoryStats` прибрано); справа «N tx» за весь час, сортування за кількістю (далі A–Z), 0 → «Not used»; тап → Edit.
- New/Edit category: заголовок Name прибрано (іконка-превʼю + поле в рядок, placeholder «Category name»); кольори — сітка 8×2 на всю ширину.
- Питання «а якщо категорій 15+» (B1 add): знято бюджетний діалог на 20 і 30 витратних категоріях — працює (сітка росте, тіло скролиться), але Period/Limit ідуть за екран. Запропоновано: топ-8 за вживанням + плитка «+N more». Чекає відповіді. CategoryPicker спільний з Add transaction — зміна зачепить і його.
- Дошка: секція «C1 rev2» на сторінці «C1 · Categories» (y 2520+).
- rev3 (коментар): «tx» замінено на число + іконку Receipt (aria «N transactions»); 0 → «Not used» лишився. Кадри list у C1 rev2 перезнято (C3.json).

## ✅ Categories затверджено — 01.12
- Кадри C1 rev2 (list з іконкою чека, add, edit, add-filled) + C1 detail / merge перенесено на сторінку «Categories · ✅ затверджено 01.12» (page 257), ряди розсунуто, сірі примітки (замінено / новий стан).
- Tags: пропускаємо — сторінку перейменовано «Tags · ✂️ прибрано з v2» з приміткою.
- Питання «топ-8 + «+N more» у CategoryPicker» лишилось без відповіді — не робив.

## Scheduled S1 — 01.12
Рішення (AskUserQuestion):
- Виконання: **лише прогноз** — платіж ніколи не стає транзакцією (прод мав Execute); минулі дати просто переходять на наступну.
- Список: **обидва варіанти** — `?list=date` (This week / Later in <month> / <next month> / Later + Ended) і `?list=repeat` (Monthly / Weekly / Yearly / Once з ≈ / mo).
- Повтори: **Once, Weekly, Monthly, Yearly + End date** (Daily і scheduled transfer — ні; fee і теги прибрано).
- Тап: **сторінка платежу** /scheduled/[id] — наступний платіж, A month / A year (або Still to pay для розстрочки), наступні дати, «Paid before» = транзакції з тією ж назвою і категорією (справжня історія, бо нічого не виконується).
Реалізація: types Repeat + endDate; finance occurrences / nextOccurrence / scheduledMonthly / scheduledSummary / scheduledHistory (upcoming переписано на occurrences, day-of-month зберігається 31→28→31); store add/update/deleteScheduled; сід v7 (+Yoga weekly, Car insurance yearly, Dentist once, Laptop instalment до березня, Gym pass завершений); components/scheduled/{scheduled-dialog,scheduled-row}.tsx (форма як Add: сума/назва/повтор/дати зліва, рахунок і категорія в бічній панелі; повтор словами + 3 наступні дати).
Дошка: сторінка «S1 · Scheduled» (11 станів × mobile/desktop, S1.json).

## ✅ Scheduled затверджено — 01.12
- Обрано групування **за повтором** (Monthly / Weekly / Yearly / Once + Ended); варіант за датою (`?list=date`) прибрано з коду.
- Кадри S1 (list-repeat, empty, add, edit, add-filled, add-yearly, detail, detail-ends, detail-ended, delete) перенесено на сторінку «Scheduled · ✅ затверджено 01.12» (page 297), ряди прод розсунуто, сірі примітки. Кадри list-date лишились на сторінці S1 як відхилений варіант.

## Wishlists W1 — 01.12
Рішення (AskUserQuestion):
- Структура: **обидва варіанти** — `?list=lists` (кілька списків, як у проді: сторінка списків → сторінка списку) і `?list=flat` (усі бажання на одній сторінці, без списків).
- Купівля: **як у проді (Confirmed = «планую купити найближчим часом») + стан Bought**. Bought не створює транзакцію (як Scheduled — лише запис), справжню витрату додаєш сам або імпортом.
- Доступність: **вплив на Runway** — «Buying them: Runway 2.9 → 2.2 mo» за формулою Home (готівка+картки, середні витрати 3 міс., без доходу); у формі — для однієї речі.
- Поля: назва, ціна + валюта, **посилання на магазин** (нове), статус. **Категорію прибрано** (у проді була; користувач не обрав «лишити»).
Реалізація: types WishStatus + url/boughtAt/description; сід v8 (3 списки, статуси, посилання); store add/update/deleteWishlist, add/update/deleteWishItem (перенесення між списками); finance wishTotals / wishRunway; components/wishlists/{wish-row,wish-dialogs,wish-summary}.tsx; /wishlists, /wishlists/[id].
- Рядок: ★ зліва перемикає Confirmed (швидка дія з проду), тап по рядку → Edit (Wish / Confirmed / Bought, список, видалення), іконка ↗ відкриває магазин. Групи Confirmed / Wishes / Bought із сумою; Bought притемнено, закреслено, з датою.
- Зведення «Planning to buy»: сума Confirmed + рядок Runway, All wishes, Bought (desktop — у правій колонці).
Дошка: сторінка «W1 · Wishlists» (12 станів × mobile/desktop, W1.json).

## Wishlists W1 rev2 — 01.12 (2 коменти)
- Обрано **список списків**; варіант flat (`?list=flat`) прибрано з коду, його кадри лишились на сторінці W1 як відхилені.
- У списку тепер **іконка й колір** (як у категорії): New / Edit list — превʼю + назва, опис, Colour 8×2, Icon. Пікери винесено в спільний `components/tinex/style-pickers.tsx` (ColourPicker, IconPicker), діалог категорій теж на них.
- У формі New / Edit wish блок List — **картки** (CategoryPicker, тепер приймає будь-що з id / name / icon / color, aria-label через `label`).
- Сід v9 (Home office — Laptop індиго, Trip to Lisbon — Plane блакитний, Gifts — Gift рожевий).
- Дошка: секція «W1 rev2» на сторінці W1 (y 2700+, 7 станів × mobile/desktop, W2.json).

## ✅ Wishlists затверджено — 01.12
- Варіант «список списків» з іконкою й кольором (W1 rev2). Кадри перенесено на сторінку «Wishlists · ✅ затверджено 01.12» (page 319): ряди прод розсунуто на +1060, add / edit взято з rev2 (списки картками), ряд category-dropdown — примітка «прибрано», нові ряди new-list (колір+іконка), edit-list, delete-list; сірі примітки «замінено».

## Import IM1 — 01.12
Рішення (AskUserQuestion):
- **3 кроки, банк сам**: файл → перевірка → готово. Банк визначається з файла (в прототипі — за розширенням: .csv → Monobank, .pdf → PrivatBank), рахунок вгадується (назва містить банк, інакше дефолтна UAH-картка); обидва можна змінити в Review.
- Формати: **лише Monobank CSV і PrivatBank PDF**. Trustee PDF і HomeBank QIF не показуємо (у проді лишити закоментованими).
- Дублікати: **у Review, вимкнені** — окрема картка «Already imported · N», рядки притемнені, без галочки (можна ввімкнути).
- **Історія з Undo**: «Recent imports» на першому кроці; Undo видаляє всі транзакції партії (з підтвердженням), також «Undo this import» на кроці Done.
Реалізація: types ImportBank / ImportBatch / Transaction.importId; сід v10 (2 партії Monobank); store importTransactions / undoImport; lib/import.ts (detectBank, guessAccount, mockStatement — 10 нових + 3 дублікати, isDuplicate, categoryFromHistory); components/import/import-review.tsx; app/import/page.tsx.
- Review: картка Statement (файл, банк, рахунок-картки), підсумок «To import» (Spent / Income, «N new names need a category»), дні з рядками; нова назва без категорії → жовтий «Pick a category», кнопка Import заблокована «Pick N categories first». Тап по рядку → «Before import» (назва, Expense/Income, категорія; «Next time X gets this category by itself»). Відомі назви — категорія з історії з позначкою Auto.
- Помилки: невідомий формат, порожній файл — inline-картка під дропзоною.
- Done: «N transactions added» + Open <рахунок> / Import another file / Undo.
Дошка: сторінка «IM1 · Import» (10 станів mobile, 8 desktop, IM1.json).

## Import IM1 rev2 — 01.12 (1 комент)
- Done: галочка не по центру — `Panel` загортає дітей у власний `<div class="relative">`, flex/items-center з className не діяв. Розкладку перенесено на внутрішній div. Та сама пастка є в `app/design/page.tsx` (5 Panel з flex у className) — не чіпав.
- Кнопки Open <рахунок> / Import another file / Undo винесено під картку (mobile — стовпцем на всю ширину, desktop — Open і Import навпіл, Undo під ними по центру). Період на окремому рядку.
- Дошка: секція «IM1 rev2» на сторінці IM1 (y 4700+, IM1b.json).

## ✅ Import затверджено — 01.12
- Кадри IM1 (+ done з rev2) перенесено на сторінку «Import · ✅ затверджено 01.12» (page 357): ряди прод розсунуто, start / review / wrong-file / preview / row-edit поруч з прод; monobank-selected, change-category і 5 рядів QIF — «Прибрано»; нові ряди error-empty, review-privat, done, undo, history-after.

## Settings ST1 — 01.12
Рішення (AskUserQuestion):
- **Dev Panel розкладено по розділах**: Export / Restore backup → Data; Delete all transactions / Delete all data → Danger zone з нормальними діалогами; Convert account currency → Edit account; Regenerate categories прибрано (Merge duplicates прибрано ще в C1).
- **Одна сторінка карток** (desktop — 2 колонки): Account · Preferences · App | Data · Danger zone · Prototype.
- Preferences: **базова валюта, тема dark/light, формат чисел** (перший день тижня — ні).
- About: **email + Sign out** (діалог замість confirm()), **версія + What's new** (відкриває той самий попап L1), **Install app (PWA)** — стани як у проді.
- Quick links (Categories / Tags / Import) не показуємо: Tags прибрано в C1, решта є в навігації. Користувач цей пункт не відмітив — перепитати.
Реалізація: app/settings/page.tsx (переписано), store restoreBackup / deleteAllTransactions / deleteAllData / convertAccount, whats-new.tsx (`openWhatsNew()`), account-dialog (зміна валюти з історією → конвертація).
- ⚠️ Це скасовує рішення A1 від 01.12 «валюту не можна змінити, якщо є транзакції»: тепер можна, з жовтим попередженням «N transactions will be converted … at today's rate (1 USD = 41.5 UAH). This can't be undone.», кнопка «Convert to USD», баланс у полі перераховується.
- Delete all data: вводиш «delete», поруч «Export backup first». На відміну від проду видаляє й бюджети, scheduled, wishlists (прод їх лишав), категорії повертаються до дефолтних.
- Restore: перевірка файла («Not a Tinex backup»), підтвердження з датою бекапу і кількостями «що є / що буде».
Дошка: сторінка «ST1 · Settings» (10 станів mobile, 9 desktop, ST1.json).

## ✅ Settings затверджено — 01.12
- Quick links прибрано остаточно, конвертація валюти в Edit account прийнята (скасовує lock з A1).
- Кадри ST1 перенесено на «Settings · ✅ затверджено 01.12» (page 411): profile → settings, currency-converter → convert, changelog → whats-new; нові ряди light, sign-out, restore, restore-bad, delete-tx, delete-all, after-delete. Старі кадри-заглушки «proto v2 · main» перенесено на сторінку ST1 (історія).

## Global G1 — 01.12
Рішення (AskUserQuestion):
- **AI chat прибрано з v2** (як QIF): у проді код закоментувати, не видаляти.
- **Навігація групами** — sidebar і More: верх Home / Transactions / Analytics; Money (Accounts, Budgets, Scheduled, Transfer analytics); Plan (Wishlists, Categories); Tools (Import, Settings); Prototype (Design system, Global states) — лише в прототипі, внизу.
- **Transfer analytics у навігації** (у More — коротко «Transfers»). Активний пункт — найдовший збіг шляху, щоб /analytics/transfers не підсвічував Analytics.
- **Бейджі уваги**: Budgets — червоний, кількість бюджетів понад ліміт; Scheduled — жовтий, платежі на сьогодні. Строгіше за Home → Needs attention (там ще 80% і тиждень наперед). Нема чого — бейджа нема (на демо-даних 01.12 так і є; на борді — після витрати 500 грн у Cafes).
- **Стани**: тости (успіх / з Undo / помилка з Retry / інфо); видалення транзакції → тост з Undo; offline — жовта смуга зверху на кожній сторінці + тост «Back online» (у проді офлайн-індикатора нема); 404 і error-сторінка (у проді нема); помилка блока «Couldn't load this» + Try again; скелетони завантаження.
Реалізація: nav-items.ts (NAV_GROUPS, activeHref), nav-badges.ts, app-shell.tsx, offline-banner.tsx, app/not-found.tsx, app/error.tsx, app/states (демо, лише прототип), store restoreTransaction, transaction-form (Undo).
Дошка: сторінка «G1 · Global» (8 mobile, 7 desktop; G1.json + G1b.json для бейджів). Шутер тепер у tmp/shoot/ (не комітити).

## ✅ Global затверджено — 01.12
- G1 без правок. Кадри перенесено на «Global · ✅ затверджено 01.12» (page 433): side-menu → More з бейджами / sidebar; ai-chat — примітка «Прибрано»; нові ряди transfers-active, offline, not-found, states, toast-success / undo / error / info. Старий кадр more-sheet → сторінка G1 (історія).
- Усі розділи дошки пройдено.

## Після затвердження — правки 02.12
- **Analytics: Custom-період.** 5-й сегмент «Custom» → діалог From / To (обидва дні включно, не пізніше сьогодні, підпис «15 Oct – 20 Nov 2026 · 37 days»). Стрілки зсувають діапазон на його довжину; тап по підпису відкриває діалог знову. Стовпці: ≤ 62 дні — по днях, ≤ 200 — по тижнях, довше — по місяцях. Порівняння — «vs previous N days». Те саме в Transfers і на сторінці категорії (посилання з Analytics передають діапазон: `?unit=custom&from=&to=`). Presets (Last 30 days тощо) не додавали — рішення AN1 у силі.
- **Categories: тап → сторінка категорії** (`/transactions/category/[id]?from=categories`), Edit / Merge / Delete — олівцем на ній. ⚠️ Скасовує C1 rev2 від 01.12 «тап → Edit».
- Код: lib/period.ts (PeriodKind, customPeriod, periodDays, periodNoun, barUnit), period-switcher.tsx (custom, CustomRangeDialog, periodQuery), finance bucketsOf, analytics / transfers / category / categories pages.

## Components (FigCraft) — 02.12
Рішення (AskUserQuestion): групи Базові / Фінансові / Shell / Feedback; токени лише dark; сторінка в tinex.figcraft.
- Сторінка «Components · dark (02.12)» (після Global). Стару скріншотну «Proto v2 · Design system» перейменовано на «… (скріни, архів)», не видалено.
- Змінні: колекція «Tinex», режим «Dark» — color/*, category/*, radius/* (55 змінних). Шрифт Inter, іконки lucide (70 компонентів, 24 / stroke 2).
- Base: Button (6 варіантів × 5 розмірів, Label, Leading icon), IconButton, Input, Select, AmountInput, Segmented item, SegmentedControl / Period, Chip, CountBadge, Badge, Switch, Checkbox.
- Finance: IconTile, TransactionRow, CategoryBreakdownRow, UpcomingRow, BudgetRing, AccountCard (Sign=), BalanceHero, Panel, WidgetCard (body — slot).
- Shell: NavItem, Sidebar, TabItem, BottomBar + FAB, MoreTile, MoreSheet, PageHeader, PeriodSwitcher (з Custom).
- Feedback: Toast ×4, Dialog (Dialog / Sheet), AlertDialog, EmptyState (Empty / Not found / Load error), Skeleton, OfflineBanner.
- Генератор: tmp/ds/gen.py + icons.mjs + run.sh (не комітити; перезапуск → новий components.figcraft, імпорт у файл — `file.import` headless з бекапом). Коментарі файла збережено (57 → 57).

## Фінальна перевірка прототипу — 02.12
- **A/B прибрано, лишається A** (рішення 02.12). Перемикач A/B, `Prefs.variant` і гілка B у BalanceHero («Available to spend» мінус заплановане) видалено; у shell лишився лише перемикач теми.
- Дати: один хелпер `lib/date-format.ts` (`dateFmt`) замість ~30 `Intl.DateTimeFormat("en-GB")`; «Sept» → «Sep».
- Panel: обгортка дітей лише при `glow` — layout-класи на Panel тепер працюють (8 блоків на /design). Форми на /design — одна під одною (були стиснуті в 3 колонки).
- Лого в сайдбарі отримало focus-ring.
- «Within budgets» на демо-даних майже збігається з поточним прогнозом — це чесний результат сіду, не баг; не чіпаю.
- `design/tinex.figcraft` не пушимо (рішення 02.12).
