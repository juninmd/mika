//! Canonical unit table with English and Portuguese aliases.
//!
//! Every entry converts through one base unit per dimension (meters, kilograms, liters,
//! seconds, meters/second, square meters, bytes and joules). Temperature is affine and is
//! handled in [`super::units`] instead of using `factor`.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Dimension {
    Length,
    Mass,
    Temperature,
    Volume,
    Time,
    Speed,
    Area,
    Data,
    Energy,
}

impl Dimension {
    pub(super) const ALL: [Dimension; 9] = [
        Dimension::Length,
        Dimension::Mass,
        Dimension::Temperature,
        Dimension::Volume,
        Dimension::Time,
        Dimension::Speed,
        Dimension::Area,
        Dimension::Data,
        Dimension::Energy,
    ];

    pub(super) const fn label(self) -> &'static str {
        match self {
            Dimension::Length => "length",
            Dimension::Mass => "mass",
            Dimension::Temperature => "temperature",
            Dimension::Volume => "volume",
            Dimension::Time => "time",
            Dimension::Speed => "speed",
            Dimension::Area => "area",
            Dimension::Data => "data",
            Dimension::Energy => "energy",
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct UnitDef {
    pub(super) id: &'static str,
    pub(super) dimension: Dimension,
    pub(super) factor: f64,
    aliases: &'static [&'static str],
}

impl UnitDef {
    const fn new(
        id: &'static str,
        dimension: Dimension,
        factor: f64,
        aliases: &'static [&'static str],
    ) -> Self {
        Self {
            id,
            dimension,
            factor,
            aliases,
        }
    }
}

/// Normalizes user input before alias lookup: trims, lowercases, folds superscripts and drops
/// internal whitespace so "km / h", "KM/H" and "fl oz" reach the table in one shape.
pub(super) fn normalize(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .replace('²', "2")
        .replace('³', "3")
        .replace('º', "°")
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect()
}

pub(super) fn find(raw: &str) -> Option<&'static UnitDef> {
    let key = normalize(raw);
    if key.is_empty() {
        return None;
    }
    UNITS
        .iter()
        .find(|unit| unit.id == key || unit.aliases.contains(&key.as_str()))
}

pub(super) fn ids_for(dimension: Dimension) -> Vec<&'static str> {
    UNITS
        .iter()
        .filter(|unit| unit.dimension == dimension)
        .map(|unit| unit.id)
        .collect()
}

const UNITS: &[UnitDef] = &[
    // Length (base: meter)
    UnitDef::new(
        "mm",
        Dimension::Length,
        0.001,
        &["millimeter", "millimeters", "milimetro", "milimetros"],
    ),
    UnitDef::new(
        "cm",
        Dimension::Length,
        0.01,
        &["centimeter", "centimeters", "centimetro", "centimetros"],
    ),
    UnitDef::new(
        "m",
        Dimension::Length,
        1.0,
        &["meter", "meters", "metro", "metros"],
    ),
    UnitDef::new(
        "km",
        Dimension::Length,
        1000.0,
        &[
            "kilometer",
            "kilometers",
            "quilometro",
            "quilometros",
            "quilômetro",
            "quilômetros",
        ],
    ),
    UnitDef::new(
        "in",
        Dimension::Length,
        0.0254,
        &["inch", "inches", "polegada", "polegadas"],
    ),
    UnitDef::new(
        "ft",
        Dimension::Length,
        0.3048,
        &["foot", "feet", "pe", "pé"],
    ),
    UnitDef::new(
        "yd",
        Dimension::Length,
        0.9144,
        &["yard", "yards", "jarda", "jardas"],
    ),
    UnitDef::new(
        "mi",
        Dimension::Length,
        1609.344,
        &["mile", "miles", "milha", "milhas"],
    ),
    UnitDef::new(
        "nmi",
        Dimension::Length,
        1852.0,
        &[
            "nauticalmile",
            "nauticalmiles",
            "milhanautica",
            "milhasnauticas",
        ],
    ),
    // Mass (base: kilogram)
    UnitDef::new(
        "mg",
        Dimension::Mass,
        1e-6,
        &["milligram", "milligrams", "miligrama", "miligramas"],
    ),
    UnitDef::new(
        "g",
        Dimension::Mass,
        0.001,
        &["gram", "grams", "grama", "gramas"],
    ),
    UnitDef::new(
        "kg",
        Dimension::Mass,
        1.0,
        &["kilogram", "kilograms", "quilograma", "quilogramas"],
    ),
    UnitDef::new(
        "t",
        Dimension::Mass,
        1000.0,
        &["tonne", "tonnes", "metricton", "tonelada", "toneladas"],
    ),
    UnitDef::new(
        "oz",
        Dimension::Mass,
        0.028_349_523_125,
        &["ounce", "ounces", "onca", "oncas", "onça", "onças"],
    ),
    UnitDef::new(
        "lb",
        Dimension::Mass,
        0.453_592_37,
        &["lbs", "pound", "pounds", "libra", "libras"],
    ),
    // Temperature (base: kelvin, affine conversion in units.rs)
    UnitDef::new("c", Dimension::Temperature, 1.0, &["°c", "degc", "celsius"]),
    UnitDef::new(
        "f",
        Dimension::Temperature,
        1.0,
        &["°f", "degf", "fahrenheit"],
    ),
    UnitDef::new("k", Dimension::Temperature, 1.0, &["kelvin"]),
    // Volume (base: liter; tsp/tbsp/cup/pt/qt/gal are US customary)
    UnitDef::new(
        "ml",
        Dimension::Volume,
        0.001,
        &["milliliter", "milliliters", "mililitro", "mililitros"],
    ),
    UnitDef::new(
        "l",
        Dimension::Volume,
        1.0,
        &["liter", "liters", "litro", "litros"],
    ),
    UnitDef::new(
        "m3",
        Dimension::Volume,
        1000.0,
        &["cubicmeter", "cubicmeters", "metrocubico", "metroscubicos"],
    ),
    UnitDef::new(
        "tsp",
        Dimension::Volume,
        0.004_928_921_593_75,
        &["teaspoon", "teaspoons", "colherdecha", "colherdechá"],
    ),
    UnitDef::new(
        "tbsp",
        Dimension::Volume,
        0.014_786_764_781_25,
        &["tablespoon", "tablespoons", "colherdesopa"],
    ),
    UnitDef::new(
        "floz",
        Dimension::Volume,
        0.029_573_529_562_5,
        &["fl_oz", "fluidounce", "fluidounces"],
    ),
    UnitDef::new(
        "cup",
        Dimension::Volume,
        0.236_588_236_5,
        &["cups", "xicara", "xicaras", "xícara", "xícaras"],
    ),
    UnitDef::new("pt", Dimension::Volume, 0.473_176_473, &["pint", "pints"]),
    UnitDef::new("qt", Dimension::Volume, 0.946_352_946, &["quart", "quarts"]),
    UnitDef::new(
        "gal",
        Dimension::Volume,
        3.785_411_784,
        &["gallon", "gallons", "galao", "galoes", "galão", "galões"],
    ),
    // Time (base: second)
    UnitDef::new(
        "ms",
        Dimension::Time,
        0.001,
        &[
            "millisecond",
            "milliseconds",
            "milissegundo",
            "milissegundos",
        ],
    ),
    UnitDef::new(
        "s",
        Dimension::Time,
        1.0,
        &["second", "seconds", "segundo", "segundos"],
    ),
    UnitDef::new(
        "min",
        Dimension::Time,
        60.0,
        &["minute", "minutes", "minuto", "minutos"],
    ),
    UnitDef::new(
        "h",
        Dimension::Time,
        3600.0,
        &["hour", "hours", "hora", "horas"],
    ),
    UnitDef::new(
        "d",
        Dimension::Time,
        86_400.0,
        &["day", "days", "dia", "dias"],
    ),
    UnitDef::new(
        "wk",
        Dimension::Time,
        604_800.0,
        &["week", "weeks", "semana", "semanas"],
    ),
    // Speed (base: meter/second)
    UnitDef::new(
        "m/s",
        Dimension::Speed,
        1.0,
        &["mps", "meterspersecond", "metresporssegundo"],
    ),
    UnitDef::new(
        "km/h",
        Dimension::Speed,
        1000.0 / 3600.0,
        &["kmh", "kph", "quilometrosporhora"],
    ),
    UnitDef::new(
        "mph",
        Dimension::Speed,
        0.44704,
        &["milesperhour", "milhaspornhora"],
    ),
    UnitDef::new(
        "kn",
        Dimension::Speed,
        1852.0 / 3600.0,
        &["knot", "knots", "no", "nos", "nó", "nós"],
    ),
    UnitDef::new("ft/s", Dimension::Speed, 0.3048, &["fps", "feetpersecond"]),
    // Area (base: square meter)
    UnitDef::new(
        "cm2",
        Dimension::Area,
        0.0001,
        &[
            "squarecentimeter",
            "centimetrosquadrado",
            "centímetrosquadrado",
        ],
    ),
    UnitDef::new(
        "m2",
        Dimension::Area,
        1.0,
        &[
            "sqm",
            "squaremeter",
            "squaremeters",
            "metroquadrado",
            "metrosquadrados",
        ],
    ),
    UnitDef::new(
        "km2",
        Dimension::Area,
        1_000_000.0,
        &[
            "squarekilometer",
            "quilometrosquadrado",
            "quilômetrosquadrado",
        ],
    ),
    UnitDef::new(
        "ha",
        Dimension::Area,
        10_000.0,
        &["hectare", "hectares", "hectar"],
    ),
    UnitDef::new(
        "ft2",
        Dimension::Area,
        0.092_903_04,
        &["sqft", "squarefoot", "squarefeet"],
    ),
    UnitDef::new(
        "in2",
        Dimension::Area,
        0.000_645_16,
        &["sqin", "squareinch", "squareinches"],
    ),
    UnitDef::new("acre", Dimension::Area, 4046.856_422_4, &["acres"]),
    // Data (base: byte; kb/mb/gb/tb are decimal, kib/mib/gib/tib are binary)
    UnitDef::new("bit", Dimension::Data, 0.125, &["bits"]),
    UnitDef::new("byte", Dimension::Data, 1.0, &["bytes"]),
    UnitDef::new("kb", Dimension::Data, 1e3, &["kilobyte", "kilobytes"]),
    UnitDef::new("kib", Dimension::Data, 1024.0, &["kibibyte", "kibibytes"]),
    UnitDef::new("mb", Dimension::Data, 1e6, &["megabyte", "megabytes"]),
    UnitDef::new(
        "mib",
        Dimension::Data,
        1_048_576.0,
        &["mebibyte", "mebibytes"],
    ),
    UnitDef::new("gb", Dimension::Data, 1e9, &["gigabyte", "gigabytes"]),
    UnitDef::new(
        "gib",
        Dimension::Data,
        1_073_741_824.0,
        &["gibibyte", "gibibytes"],
    ),
    UnitDef::new("tb", Dimension::Data, 1e12, &["terabyte", "terabytes"]),
    UnitDef::new(
        "tib",
        Dimension::Data,
        1_099_511_627_776.0,
        &["tebibyte", "tebibytes"],
    ),
    // Energy (base: joule)
    UnitDef::new("j", Dimension::Energy, 1.0, &["joule", "joules"]),
    UnitDef::new(
        "kj",
        Dimension::Energy,
        1000.0,
        &["kilojoule", "kilojoules"],
    ),
    UnitDef::new(
        "cal",
        Dimension::Energy,
        4.184,
        &["calorie", "calories", "caloria", "calorias"],
    ),
    UnitDef::new(
        "kcal",
        Dimension::Energy,
        4184.0,
        &[
            "kilocalorie",
            "kilocalories",
            "quilocaloria",
            "quilocalorias",
        ],
    ),
    UnitDef::new("wh", Dimension::Energy, 3600.0, &["watthour", "watthours"]),
    UnitDef::new(
        "kwh",
        Dimension::Energy,
        3_600_000.0,
        &["kilowatthour", "kilowatthours"],
    ),
];
