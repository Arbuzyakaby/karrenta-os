//! KarrentaOS 7.8 «How Welcome is Your Love» — Native Rust Soul Engine (`/system/soul/*`).
//!
//! Keeps all soulful phrases, time-of-day greetings, app whispers, calculator easter eggs,
//! warmth counters, and Frog Master («Лягушка-мастер») lore in native Rust rather than JS.

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Default)]
pub struct SoulState {
    pub love_count: AtomicU64,
    pub frog_pets: AtomicU64,
    pub quote_cursor: AtomicU64,
}

impl SoulState {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            love_count: AtomicU64::new(78),
            frog_pets: AtomicU64::new(0),
            quote_cursor: AtomicU64::new(0),
        })
    }
}

pub fn router() -> Router {
    let state = SoulState::new();
    Router::new()
        .route("/system/soul/greeting", get(handle_greeting))
        .route("/system/soul/quote", get(handle_quote))
        .route("/system/soul/frog", get(handle_frog))
        .route("/system/soul/frog/pet", post(handle_frog_pet))
        .route("/system/soul/love", post(handle_love))
        .route("/system/soul/calc-egg", get(handle_calc_egg))
        .route("/system/soul/stats", get(handle_stats))
        .with_state(state)
}

// ---------------------------------------------------------------------------
// Phrase banks (all stored natively in Rust)
// ---------------------------------------------------------------------------

const MORNING_GREETINGS: &[&str] = &[
    "Доброе утро. Пусть день сложится мягко и без суеты.",
    "Утро на месте, кофе в кружке, пиксели ровные.",
    "Новый лист, свежий воздух и ни одной лишней вкладки.",
    "Тихое утро — лучший момент для больших и добрых дел.",
    "Просыпаемся не спеша. Мир подождёт, пока ты настроишься.",
    "Светлое утро из Минска. Рады видеть тебя снова.",
];

const DAY_GREETINGS: &[&str] = &[
    "Порядок в форме, тепло в деле.",
    "Хороший ритм — когда работа приносит спокойную радость.",
    "Сделай паузу на минуту, расправь плечи и улыбнись.",
    "Каждый аккуратный шаг приближает к красивому результату.",
    "Твоё пространство рядом и готово помочь.",
    "Как же приятно, когда всё под рукой и ничего не шумит.",
];

const EVENING_GREETINGS: &[&str] = &[
    "Добрый вечер. Самое время замедлиться и выдохнуть.",
    "Огни за окном, тёплый экран и спокойные мысли.",
    "Вечер бережно собирает итоги дня. Ты молодец.",
    "Хорошо, когда вечером можно просто побыть в тишине.",
    "Пусть остаток вечера будет таким же уютным, как любимый плед.",
    "Вечерний свет мягче, а идеи — глубже.",
];

const NIGHT_GREETINGS: &[&str] = &[
    "Тихой ночи. Если не спится — мы побудем рядом.",
    "Ночной режим: меньше шума, больше искренности.",
    "Поздний час для самых честных мыслей и смелых эскизов.",
    "Не засиживайся слишком долго — завтра тоже будет хороший день.",
    "Город спит, сервер на Rust тихо мурлычет.",
    "Ночь любит аккуратные строки и тёплый чай.",
];

const NOTES_WHISPERS: &[&str] = &[
    "О чём сегодня думается? Даже пара честных строк — уже начало.",
    "Тишина, курсор и твоя мысль — ничего лишнего.",
    "Хорошие идеи часто приходят шёпотом. Запиши, пока не улетели.",
    "Не обязательно писать идеально — достаточно писать по-настоящему.",
    "Каждая заметка — это маленькое письмо себе в будущее.",
    "Слова любят порядок, но ещё больше — искренность.",
];

const FOCUS_WHISPERS: &[&str] = &[
    "Один шаг в тишине стоит громкой суеты.",
    "Глубокий вдох. Сейчас есть только эта задача и ты.",
    "Ты справляешься лучше, чем кажется. Держим ритм.",
    "Когда таймер прозвенит — обязательно сделай глоток воды.",
    "Спокойная концентрация творит маленькие чудеса.",
    "Никто не торопит. Просто идём ровно и с душой.",
];

const MUSIC_WHISPERS: &[&str] = &[
    "Для тихого вечера с тёплым чаем и выключенным шумом.",
    "Когда за окном фонари, а в наушниках — свой маленький мир.",
    "Музыка чинит настроение быстрее любого перезапуска.",
    "Хороший трек делает даже рутину похожей на кино.",
    "Слушаем сердцем — байты подождут.",
];

const TRASH_WHISPERS: &[&str] = &[
    "Здесь тихо и легко — ничего лишнего не держит прошлое.",
    "Отпускать ненужное — тоже забота о себе.",
    "Корзина пуста, а Лягушка-мастер следит, чтобы ничего важного не пропало.",
];

const FILES_WHISPERS: &[&str] = &[
    "В этой папке пока тихо — перетащи файл или создай что-то новое.",
    "Чистая полка ждёт твоих проектов, снимков и идей.",
    "Аккуратные папки — маленький островок спокойствия.",
];

const BROWSER_WHISPERS: &[&str] = &[
    "Куда заглянем сегодня? Сеть огромна, но дома уютнее.",
    "Открывай новое с любопытством и лёгким сердцем.",
    "Хорошая статья и чашка чая — идеальная пара.",
];

const GAMES_WHISPERS: &[&str] = &[
    "Ещё один раунд — и рекорд точно будет твоим!",
    "Перерыв на игру — законный способ перезагрузить голову.",
    "Главное не счёт, а улыбка в процессе.",
];

const TERMINAL_WHISPERS: &[&str] = &[
    "Командная строка тоже умеет быть тёплой. Попробуй команды love и frog.",
    "Чистый вывод, быстрый Rust и ноль лишней суеты.",
    "Всё под контролем. Введи soul для тёплой мысли дня.",
];

const CALENDAR_WHISPERS: &[&str] = &[
    "Впереди свободный день — оставь немного места и для отдыха.",
    "Лучший план — тот, в котором есть время для себя.",
    "Каждый день заслуживает хотя бы одного маленького повода улыбнуться.",
];

const TASKS_WHISPERS: &[&str] = &[
    "Список чист — можно просто перевести дух.",
    "Маленькая галочка сегодня — большое спокойствие вечером.",
    "Не бери на себя всё сразу. Начни с одного доброго шага.",
];

const ABOUT_WHISPERS: &[&str] = &[
    "Сделано с любовью небольшой командой из Минска — чтобы за экраном было тепло.",
    "How Welcome is Your Love — обновление про душу, тишину и бережный код.",
    "Меньше тяжёлого JS, больше честного Rust и живых мелочей для улыбки.",
];

const FROG_QUOTES: &[&str] = &[
    "Ква! Подтянул пару болтов в ядре Rust — теперь окна летают ещё мягче.",
    "Росток на кепке говорит: сегодня отличный день для тёплого кода.",
    "Лягушка-мастер на смене! Если что-то заскрипит — гаечный ключ всегда при мне.",
    "Ква-ква! Вырезали ещё мегабайт лишнего JS. Дышится легче, правда?",
    "Спасибо, что погладил! +10 к уюту рабочего стола и +100 к доброте.",
    "Из Минска с лягушачьей заботой: не забывай пить воду и разминать спину.",
    "Мой секрет идеального интерфейса? 0px углы, честный Rust и щепотка любви.",
    "Ква! Если устал — просто открой Музыку и посмотри на мой росток. Помогает.",
    "Проверил все 11 языков системы — ни одной лишней соринки!",
    "How Welcome is Your Love! Даже гаечный ключ сегодня блестит теплее обычного.",
];

const LOVE_RESPONSES: &[&str] = &[
    "Тепло долетело до Минска! Команда Karrenta Nova Studios улыбается.",
    "Сердце 7.8 отозвалось! Пусть это тепло вернётся к тебе вдвойне.",
    "Принято с благодарностью. Как же приятно, что ты здесь.",
    "Лягушка-мастер бережно сложила твоё тепло в ядро системы.",
    "How Welcome is Your Love — и ты всегда здесь желанный гость.",
];

#[derive(Deserialize)]
pub struct GreetingQuery {
    pub hour: Option<u8>,
    pub name: Option<String>,
    pub seed: Option<u64>,
}

#[derive(Serialize)]
pub struct GreetingResponse {
    pub period: &'static str,
    pub period_label: &'static str,
    pub greeting: String,
    pub phrase: &'static str,
    pub codename: &'static str,
    pub version: &'static str,
}

#[derive(Deserialize)]
pub struct QuoteQuery {
    pub app: Option<String>,
    pub seed: Option<u64>,
}

#[derive(Serialize)]
pub struct QuoteResponse {
    pub app: String,
    pub phrase: &'static str,
    pub total_phrases: usize,
}

#[derive(Serialize)]
pub struct FrogResponse {
    pub name: &'static str,
    pub title: &'static str,
    pub pets: u64,
    pub rank: &'static str,
    pub quote: &'static str,
    pub svg_path: &'static str,
}

#[derive(Serialize)]
pub struct LoveResponse {
    pub count: u64,
    pub message: &'static str,
}

#[derive(Deserialize)]
pub struct CalcEggQuery {
    pub value: Option<String>,
}

#[derive(Serialize)]
pub struct CalcEggResponse {
    pub matched: bool,
    pub note: &'static str,
}

#[derive(Serialize)]
pub struct SoulStatsResponse {
    pub version: &'static str,
    pub codename: &'static str,
    pub engine: &'static str,
    pub total_phrases: usize,
    pub love_count: u64,
    pub frog_pets: u64,
    pub frog_rank: &'static str,
}

fn current_seed(state: &SoulState, user_seed: Option<u64>) -> usize {
    if let Some(s) = user_seed {
        return s as usize;
    }
    let step = state.quote_cursor.fetch_add(1, Ordering::Relaxed);
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    (secs / 60).wrapping_add(step) as usize
}

fn frog_rank(pets: u64) -> &'static str {
    match pets {
        0 => "Любопытный гость",
        1..=3 => "Добрый знакомый",
        4..=9 => "Напарник по цеху",
        10..=24 => "Хранитель гаечного ключа",
        _ => "Лучший друг Лягушки-мастера",
    }
}

pub fn total_phrase_count() -> usize {
    MORNING_GREETINGS.len()
        + DAY_GREETINGS.len()
        + EVENING_GREETINGS.len()
        + NIGHT_GREETINGS.len()
        + NOTES_WHISPERS.len()
        + FOCUS_WHISPERS.len()
        + MUSIC_WHISPERS.len()
        + TRASH_WHISPERS.len()
        + FILES_WHISPERS.len()
        + BROWSER_WHISPERS.len()
        + GAMES_WHISPERS.len()
        + TERMINAL_WHISPERS.len()
        + CALENDAR_WHISPERS.len()
        + TASKS_WHISPERS.len()
        + ABOUT_WHISPERS.len()
        + FROG_QUOTES.len()
        + LOVE_RESPONSES.len()
}

pub fn pick_app_phrase(app: &str, idx: usize) -> &'static str {
    let bank: &[&str] = match app.to_ascii_lowercase().as_str() {
        "notes" | "notepad" => NOTES_WHISPERS,
        "focus" => FOCUS_WHISPERS,
        "music" => MUSIC_WHISPERS,
        "trash" => TRASH_WHISPERS,
        "files" | "explorer" => FILES_WHISPERS,
        "browser" => BROWSER_WHISPERS,
        "games" => GAMES_WHISPERS,
        "terminal" => TERMINAL_WHISPERS,
        "calendar" => CALENDAR_WHISPERS,
        "tasks" | "plans" => TASKS_WHISPERS,
        "about" => ABOUT_WHISPERS,
        "frog" => FROG_QUOTES,
        "morning" => MORNING_GREETINGS,
        "day" => DAY_GREETINGS,
        "evening" => EVENING_GREETINGS,
        "night" => NIGHT_GREETINGS,
        _ => DAY_GREETINGS,
    };
    bank[idx % bank.len()]
}

pub fn lookup_calc_egg(raw: &str) -> Option<&'static str> {
    let clean = raw.trim().replace(',', ".").replace(' ', "");
    match clean.as_str() {
        "42" => Some("Ответ на главный вопрос жизни, вселенной и всего такого."),
        "7.8" | "7.80" => Some("KarrentaOS 7.8 «How Welcome is Your Love» ♥"),
        "143" => Some("1-4-3 — «I love you» на старом добром языке пейджеров ♥"),
        "404" => Some("Ошибка 404: плохое настроение не найдено."),
        "365" => Some("Целый год тёплых дней впереди."),
        "1337" => Some("Лягушка-мастер одобряет этот элитный расчёт!"),
        "3.14" | "3.1415" | "3.14159" | "3.1415926" => Some("Вкусное число π — почти как домашний пирог."),
        "100" => Some("Сто из ста — идеальный баланс."),
        "2026" => Some("Год Мозаики и KarrentaOS 7.8."),
        _ => None,
    }
}

async fn handle_greeting(
    State(state): State<Arc<SoulState>>,
    Query(q): Query<GreetingQuery>,
) -> Json<GreetingResponse> {
    let hour = q.hour.unwrap_or(12) % 24;
    let (period, period_label, salutation, bank) = match hour {
        5..=11 => ("morning", "Утро", "Доброе утро", MORNING_GREETINGS),
        12..=17 => ("day", "День", "Добрый день", DAY_GREETINGS),
        18..=22 => ("evening", "Вечер", "Добрый вечер", EVENING_GREETINGS),
        _ => ("night", "Ночь", "Доброй ночи", NIGHT_GREETINGS),
    };
    let idx = current_seed(&state, q.seed);
    let phrase = bank[idx % bank.len()];
    let greeting = match q.name.as_deref().map(str::trim).filter(|n| !n.is_empty() && *n != "Гость") {
        Some(name) => format!("{salutation}, {name}"),
        None => salutation.to_string(),
    };
    Json(GreetingResponse {
        period,
        period_label,
        greeting,
        phrase,
        codename: "How Welcome is Your Love",
        version: env!("CARGO_PKG_VERSION"),
    })
}

async fn handle_quote(
    State(state): State<Arc<SoulState>>,
    Query(q): Query<QuoteQuery>,
) -> Json<QuoteResponse> {
    let app = q.app.unwrap_or_else(|| "desktop".to_string());
    let idx = current_seed(&state, q.seed);
    let phrase = pick_app_phrase(&app, idx);
    Json(QuoteResponse {
        app,
        phrase,
        total_phrases: total_phrase_count(),
    })
}

async fn handle_frog(State(state): State<Arc<SoulState>>) -> Json<FrogResponse> {
    let pets = state.frog_pets.load(Ordering::Relaxed);
    let idx = current_seed(&state, None);
    Json(FrogResponse {
        name: "Лягушка-мастер",
        title: "Хранитель уюта и гаечного ключа",
        pets,
        rank: frog_rank(pets),
        quote: FROG_QUOTES[idx % FROG_QUOTES.len()],
        svg_path: "./assets/frog.svg",
    })
}

async fn handle_frog_pet(State(state): State<Arc<SoulState>>) -> Json<FrogResponse> {
    let pets = state.frog_pets.fetch_add(1, Ordering::Relaxed) + 1;
    let quote = FROG_QUOTES[(pets as usize) % FROG_QUOTES.len()];
    Json(FrogResponse {
        name: "Лягушка-мастер",
        title: "Хранитель уюта и гаечного ключа",
        pets,
        rank: frog_rank(pets),
        quote,
        svg_path: "./assets/frog.svg",
    })
}

async fn handle_love(State(state): State<Arc<SoulState>>) -> Json<LoveResponse> {
    let count = state.love_count.fetch_add(1, Ordering::Relaxed) + 1;
    let message = LOVE_RESPONSES[(count as usize) % LOVE_RESPONSES.len()];
    Json(LoveResponse { count, message })
}

async fn handle_calc_egg(Query(q): Query<CalcEggQuery>) -> Json<CalcEggResponse> {
    let raw = q.value.unwrap_or_default();
    match lookup_calc_egg(&raw) {
        Some(note) => Json(CalcEggResponse { matched: true, note }),
        None => Json(CalcEggResponse { matched: false, note: "" }),
    }
}

async fn handle_stats(State(state): State<Arc<SoulState>>) -> Json<SoulStatsResponse> {
    let pets = state.frog_pets.load(Ordering::Relaxed);
    Json(SoulStatsResponse {
        version: env!("CARGO_PKG_VERSION"),
        codename: "How Welcome is Your Love",
        engine: "Rust Soul Engine 7.8",
        total_phrases: total_phrase_count(),
        love_count: state.love_count.load(Ordering::Relaxed),
        frog_pets: pets,
        frog_rank: frog_rank(pets),
    })
}
