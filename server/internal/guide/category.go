package guide

import "strings"

// SportsCategory recognizes common guide labels even without a scoreboard
// match. Use explicit category fields, never substrings of a program title.
func SportsCategory(category string) bool {
	if category == "" {
		return false
	}
	text := strings.ToLower(category)
	for _, word := range strings.FieldsFunc(text, func(r rune) bool { return strings.ContainsRune(",;／/，、|: -", r) }) {
		switch word {
		case "sport", "sports", "sporting", "sportif", "sportifs", "sportivo", "sportivi", "deporte", "deportes", "desporto", "desportos", "esporte", "esportes", "sportarten", "esports", "esport", "idrott", "urheilu", "spor", "sporty", "спорт", "спортивные", "спортни", "спортивні", "αθλητικά", "رياضة", "الرياضة", "رياضي", "رياضية", "ספורט", "खेल", "กีฬา", "olahraga", "スポーツ", "스포츠", "体育", "體育", "足球", "野球", "サッカー", "football", "basketball", "baseball", "soccer", "hockey", "rugby", "cricket", "tennis", "fútbol", "futebol", "fußball":
			return true
		}
	}
	return false
}
