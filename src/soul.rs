//! Лягушка-мастер 2.1 и реплики KarrentaOS 8.2 «I Kissed Lstick».
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const CODENAME: &str = "I Kissed Lstick";

const MORNING_PHRASES: &[&str] = &[
    "Доброе утро. Чистый Rust, ясный день и ноль лишних вкладок.",
    "Утро на месте, кофе в кружке, пиксели ровные.",
    "На крышах уже светло. Город проснулся.",
    "Новый лист, свежий воздух и нативная скорость с первой миллисекунды.",
    "Светлое утро из Минска. Рады видеть тебя снова.",
];

const DAY_PHRASES: &[&str] = &[
    "Порядок в форме, тепло в деле, 100% Rust под капотом.",
    "Хороший ритм — когда работа приносит спокойную радость.",
    "Ни одного браузерного движка — только тёплое нативное пространство.",
    "Сделай паузу на минуту, расправь плечи и улыбнись.",
    "Пора открыть окно. Хотя бы в Блокноте.",
];

const EVENING_PHRASES: &[&str] = &[
    "Добрый вечер. Самое время замедлиться и выдохнуть.",
    "Огни за окном, тёплый экран и спокойные мысли.",
    "Вечер бережно собирает итоги дня. Ты молодец.",
    "Хорошо, когда вечером можно просто побыть в тишине.",
];

const NIGHT_PHRASES: &[&str] = &[
    "Тихой ночи. Если не спится — мы побудем рядом.",
    "Ночной режим: меньше шума, больше искренности.",
    "Город спит, нативное ядро Rust тихо мурлычет.",
    "Не засиживайся слишком долго — завтра тоже будет хороший день.",
];

const NOTES_PHRASES: &[&str] = &[
    "Тишина, курсор и твоя мысль — ничего лишнего.",
    "О чём сегодня думается? Даже пара честных строк — уже начало.",
    "Хорошие идеи часто приходят шёпотом. Запиши, пока не улетели.",
    "Каждая заметка — это маленькое письмо себе в будущее.",
];

const FOCUS_PHRASES: &[&str] = &[
    "Один шаг в тишине стоит громкой суеты.",
    "Глубокий вдох. Сейчас есть только эта задача и ты.",
    "Когда таймер прозвенит — обязательно сделай глоток воды.",
    "Спокойная концентрация творит маленькие чудеса.",
];

const TRASH_PHRASES: &[&str] = &[
    "Здесь тихо и легко — ничего лишнего не держит прошлое.",
    "Отпускать ненужное — тоже забота о себе.",
    "Корзина пуста, а Лягушка-мастер следит, чтобы ничего важного не пропало.",
];

const ABOUT_PHRASES: &[&str] = &[
    "Сделано с любовью небольшой командой из Минска — на 100% чистом Rust.",
    "Lstick — коротко от Lipstick. А ты уже пробовал двигать фигуры?",
    "0% JS, 0% HTML, 0% CSS, 0 WebView2 — 100% честный Rust и Лягушка-мастер.",
];

const FROG_QUOTES: &[&str] = &[
    "Вон в том окне свет горит. Кажется, там тоже пишут код.",
    "Ква! Я тут слежу за фонарями. Один иногда притворяется луной.",
    "У меня в кармане ключ на восемь. От чего он, пока не знаю.",
    "Сегодня поймал снежинку. До дома не донёс.",
    "С верхушки фонаря видно самый край обоев.",
    "Если погасить все восемь фонарей, я всё равно найду дорогу.",
    "Загляни в мой дневник. Там целая улица.",
    "Место на скамейке свободно.",
    "Проверил все углы. По-прежнему прямые.",
];

const LOVE_RESPONSES: &[&str] = &[
    "Тепло долетело до Минска! Команда Karrenta Nova Studios улыбается.",
    "На улице стало на один огонёк теплее.",
    "Принято с благодарностью. Как же приятно, что ты здесь.",
    "Лягушка-мастер бережно сложила твоё тепло в ядро Rust.",
];

#[derive(Clone, Debug)]
pub struct SoulEngine {
    pub love_count: u64,
    pub frog_pets: u64,
    pub cursor: usize,
}

impl Default for SoulEngine {
    fn default() -> Self {
        Self {
            love_count: 79,
            frog_pets: 0,
            cursor: 0,
        }
    }
}

impl SoulEngine {
    pub fn greeting_for_hour(&self, hour: u32, name: &str) -> (String, &'static str) {
        let (salutation, bank) = match hour % 24 {
            5..=11 => ("Доброе утро", MORNING_PHRASES),
            12..=17 => ("Добрый день", DAY_PHRASES),
            18..=22 => ("Добрый вечер", EVENING_PHRASES),
            _ => ("Доброй ночи", NIGHT_PHRASES),
        };
        let greet = if name.trim().is_empty() || name.trim() == "Гость" {
            salutation.to_string()
        } else {
            format!("{salutation}, {}", name.trim())
        };
        (greet, bank[self.cursor % bank.len()])
    }

    pub fn next_phrase(&mut self, app: &str) -> &'static str {
        self.cursor = self.cursor.wrapping_add(1);
        self.phrase_for(app)
    }

    pub fn phrase_for(&self, app: &str) -> &'static str {
        let bank: &[&str] = match app {
            "notes" => NOTES_PHRASES,
            "focus" => FOCUS_PHRASES,
            "trash" => TRASH_PHRASES,
            "about" => ABOUT_PHRASES,
            "frog" => FROG_QUOTES,
            _ => DAY_PHRASES,
        };
        bank[self.cursor % bank.len()]
    }

    pub fn pet_frog(&mut self) -> (&'static str, &'static str, u64) {
        self.frog_pets = self.frog_pets.saturating_add(1);
        let quote = FROG_QUOTES[(self.frog_pets as usize) % FROG_QUOTES.len()];
        let rank = Self::frog_rank(self.frog_pets);
        (quote, rank, self.frog_pets)
    }

    pub fn frog_rank(pets: u64) -> &'static str {
        match pets {
            0 => "Любопытный гость",
            1..=3 => "Добрый знакомый",
            4..=9 => "Напарник по цеху",
            10..=24 => "Хранитель гаечного ключа",
            _ => "Лучший друг Лягушки-мастера",
        }
    }

    pub fn send_love(&mut self) -> (u64, &'static str) {
        self.love_count = self.love_count.saturating_add(1);
        let msg = LOVE_RESPONSES[(self.love_count as usize) % LOVE_RESPONSES.len()];
        (self.love_count, msg)
    }

    pub fn calc_egg(raw: &str) -> Option<&'static str> {
        let clean = raw.trim().replace(',', ".").replace(' ', "");
        match clean.as_str() {
            "8.1" | "8.10" => Some("Never Say Karrenta — 8.1! Жёлтый #FFEB3B, жёсткая тень и чистый TTY."),
            "8.2" | "8.20" => Some("I Kissed Lstick — 8.2! Здесь можно выйти за сетку."),
            "8" | "8.0" => Some("Восемь фонарей, одна улица. Попробуйте погасить все."),
            "42" => Some("Ответ на главный вопрос жизни, вселенной и всего такого."),
            "7.9" | "7.90" => Some("KarrentaOS 7.9 «Rust my Soul» — 100% Pure Rust!"),
            "143" => Some("1-4-3 — «I love you» на старом добром языке пейджеров."),
            "404" => Some("Ошибка 404: ни одного байта JS не найдено!"),
            "1337" => Some("Лягушка-мастер одобряет этот элитный расчёт!"),
            "3.14" | "3.1415" | "3.14159" => Some("Вкусное число π — почти как домашний пирог."),
            "100" => Some("100% чистый Rust — идеальный баланс."),
            _ => None,
        }
    }

    pub fn total_phrases() -> usize {
        MORNING_PHRASES.len()
            + DAY_PHRASES.len()
            + EVENING_PHRASES.len()
            + NIGHT_PHRASES.len()
            + NOTES_PHRASES.len()
            + FOCUS_PHRASES.len()
            + TRASH_PHRASES.len()
            + ABOUT_PHRASES.len()
            + FROG_QUOTES.len()
            + LOVE_RESPONSES.len()
    }
}
