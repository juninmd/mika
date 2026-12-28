//! The codes people write for a state ("Bom Jesus, RS"). The source only knows the names, and answers with the
//! namesake of another state in silence.

/// ISO 3166-2:BR.
const BRAZIL: [(&str, &str); 27] = [
    ("AC", "Acre"), ("AL", "Alagoas"), ("AM", "Amazonas"), ("AP", "Amapá"), ("BA", "Bahia"), ("CE", "Ceará"), ("DF", "Distrito Federal"),
    ("ES", "Espírito Santo"), ("GO", "Goiás"), ("MA", "Maranhão"), ("MG", "Minas Gerais"), ("MS", "Mato Grosso do Sul"), ("MT", "Mato Grosso"),
    ("PA", "Pará"), ("PB", "Paraíba"), ("PE", "Pernambuco"), ("PI", "Piauí"), ("PR", "Paraná"), ("RJ", "Rio de Janeiro"),
    ("RN", "Rio Grande do Norte"), ("RO", "Rondônia"), ("RR", "Roraima"), ("RS", "Rio Grande do Sul"), ("SC", "Santa Catarina"),
    ("SE", "Sergipe"), ("SP", "São Paulo"), ("TO", "Tocantins"),
];

/// Anything that is not one of the codes comes back as it is.
pub(super) fn name(word: &str) -> &str {
    BRAZIL.iter().find(|(code, _)| code.eq_ignore_ascii_case(word.trim())).map_or(word, |(_, name)| name)
}
