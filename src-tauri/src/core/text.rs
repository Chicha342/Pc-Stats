//! The few strings the Rust side shows itself (tray menu, notifications), in ru / uk / en.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    Ru,
    Uk,
    En,
}

impl Lang {
    pub fn parse(s: &str) -> Self {
        match s {
            "uk" => Lang::Uk,
            "en" => Lang::En,
            _ => Lang::Ru,
        }
    }
}

pub struct Tray {
    pub open: &'static str,
    pub pause: &'static str,
    pub quit: &'static str,
    pub paused_tip: &'static str,
}

pub fn tray(l: Lang) -> Tray {
    match l {
        Lang::Ru => Tray { open: "Открыть PC Stats", pause: "Пауза трекинга", quit: "Выход", paused_tip: "PC Stats — пауза" },
        Lang::Uk => Tray { open: "Відкрити PC Stats", pause: "Пауза трекінгу", quit: "Вихід", paused_tip: "PC Stats — пауза" },
        Lang::En => Tray { open: "Open PC Stats", pause: "Pause tracking", quit: "Quit", paused_tip: "PC Stats — paused" },
    }
}

pub fn duration(l: Lang, ms: i64) -> String {
    let mins = (ms.max(0) + 30_000) / 60_000;
    let (h, m) = (mins / 60, mins % 60);
    let (hu, mu) = match l {
        Lang::Ru => (" ч", " мин"),
        Lang::Uk => (" год", " хв"),
        Lang::En => ("h", "m"),
    };
    match (h, m) {
        (0, m) => format!("{m}{mu}"),
        (h, 0) => format!("{h}{hu}"),
        (h, m) => format!("{h}{hu} {m}{mu}"),
    }
}

pub fn category(l: Lang, key: &str) -> String {
    let s = match (l, key) {
        (Lang::Ru, "work") => "Работа",
        (Lang::Ru, "study") => "Учёба",
        (Lang::Ru, "games") => "Игры",
        (Lang::Ru, "social") => "Общение",
        (Lang::Ru, "media") => "Медиа",
        (Lang::Ru, _) => "Другое",
        (Lang::Uk, "work") => "Робота",
        (Lang::Uk, "study") => "Навчання",
        (Lang::Uk, "games") => "Ігри",
        (Lang::Uk, "social") => "Спілкування",
        (Lang::Uk, "media") => "Медіа",
        (Lang::Uk, _) => "Інше",
        (Lang::En, "work") => "Work",
        (Lang::En, "study") => "Study",
        (Lang::En, "games") => "Games",
        (Lang::En, "social") => "Social",
        (Lang::En, "media") => "Media",
        (Lang::En, _) => "Other",
    };
    s.to_string()
}

/// (title, body) of a goal / limit notification.
pub fn alert(l: Lang, a: &crate::db::goals::Alert) -> (String, String) {
    let name = match a.scope.as_str() {
        "total" => match l {
            Lang::Ru => "Экранное время".to_string(),
            Lang::Uk => "Екранний час".to_string(),
            Lang::En => "Screen time".to_string(),
        },
        "category" => a.target_name.clone().unwrap_or_else(|| category(l, a.target_key.as_deref().unwrap_or("other"))),
        _ => a.target_name.clone().unwrap_or_else(|| "?".into()),
    };
    let used = duration(l, a.today_ms);
    let target = duration(l, a.minutes * 60_000);
    match (a.kind.as_str(), a.level, l) {
        ("limit", 80, Lang::Ru) => (format!("Почти лимит: {name}"), format!("Сегодня {used} из {target}.")),
        ("limit", 80, Lang::Uk) => (format!("Майже ліміт: {name}"), format!("Сьогодні {used} з {target}.")),
        ("limit", 80, Lang::En) => (format!("Almost at the limit: {name}"), format!("{used} of {target} today.")),
        ("limit", _, Lang::Ru) => (format!("Лимит исчерпан: {name}"), format!("Сегодня уже {used} при лимите {target}.")),
        ("limit", _, Lang::Uk) => (format!("Ліміт вичерпано: {name}"), format!("Сьогодні вже {used} при ліміті {target}.")),
        ("limit", _, Lang::En) => (format!("Limit reached: {name}"), format!("{used} today, the limit is {target}.")),
        (_, _, Lang::Ru) => (format!("Цель выполнена: {name}"), format!("{used} — цель {target} на сегодня достигнута.")),
        (_, _, Lang::Uk) => (format!("Ціль виконано: {name}"), format!("{used} — ціль {target} на сьогодні досягнуто.")),
        (_, _, Lang::En) => (format!("Goal reached: {name}"), format!("{used} — today's goal of {target} is done.")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::goals::Alert;

    #[test]
    fn durations() {
        assert_eq!(duration(Lang::Ru, 0), "0 мин");
        assert_eq!(duration(Lang::Ru, 90 * 60_000), "1 ч 30 мин");
        assert_eq!(duration(Lang::Uk, 120 * 60_000), "2 год");
        assert_eq!(duration(Lang::En, 61 * 60_000 + 40_000), "1h 2m");
    }

    #[test]
    fn alert_texts() {
        let a = Alert {
            goal_id: 1,
            kind: "limit".into(),
            scope: "category".into(),
            target_name: None,
            target_key: Some("games".into()),
            level: 80,
            minutes: 60,
            today_ms: 48 * 60_000,
        };
        assert_eq!(alert(Lang::Ru, &a), ("Почти лимит: Игры".into(), "Сегодня 48 мин из 1 ч.".into()));
        let g = Alert { kind: "goal".into(), scope: "total".into(), level: 100, today_ms: 61 * 60_000, ..a };
        assert_eq!(alert(Lang::En, &g).0, "Goal reached: Screen time");
    }
}
