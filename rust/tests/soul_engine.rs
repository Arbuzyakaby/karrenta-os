use karrenta_server::soul::{lookup_calc_egg, pick_app_phrase, total_phrase_count};

#[test]
fn soul_phrase_bank_is_rich_and_non_empty() {
    assert!(total_phrase_count() >= 60, "expected >= 60 soulful phrases in Rust");
    for app in [
        "notes", "focus", "music", "trash", "files", "browser", "games", "terminal", "calendar",
        "tasks", "about", "frog", "morning", "day", "evening", "night",
    ] {
        let p0 = pick_app_phrase(app, 0);
        let p1 = pick_app_phrase(app, 1);
        assert!(!p0.is_empty(), "empty phrase for {app}");
        assert!(!p1.is_empty(), "empty second phrase for {app}");
    }
}

#[test]
fn calc_soul_eggs_match_special_numbers() {
    assert!(lookup_calc_egg("42").is_some());
    assert!(lookup_calc_egg("7.8").is_some());
    assert!(lookup_calc_egg("143").is_some());
    assert!(lookup_calc_egg("404").is_some());
    assert!(lookup_calc_egg("1337").is_some());
    assert!(lookup_calc_egg("999999").is_none());
}
