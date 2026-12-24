using System.Globalization;
using System.Text;

namespace CorpusLens.Infrastructure;

public static class LexicalQuery
{
    private static readonly HashSet<string> English = new(StringComparer.Ordinal)
    {
        "a", "about", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "how", "i", "in", "is", "it", "me", "of", "on", "or", "please", "says", "show", "the", "to", "was", "were", "what", "when", "where", "which", "who", "why", "with"
    };
    private static readonly HashSet<string> Spanish = new(StringComparer.Ordinal)
    {
        "a", "al", "ante", "como", "con", "de", "del", "dice", "dime", "el", "en", "es", "esta", "este", "favor", "la", "las", "le", "les", "lo", "los", "mostrarme", "para", "podrias", "por", "que", "se", "su", "sus", "un", "una", "y"
    };

    public static string[] Terms(string query, string language)
    {
        var all = Tokenize(query).Distinct(StringComparer.Ordinal).Take(32).ToArray();
        var stopwords = language == "S" ? Spanish : English;
        var content = all.Where(t => !stopwords.Contains(t)).ToArray();
        return content.Length > 0 ? content : all;
    }

    internal static string[] Tokenize(string text)
    {
        var terms = new List<string>();
        var word = new StringBuilder();
        var scalarCount = 0;
        var startsWithDigit = false;
        foreach (var rune in text.Normalize(NormalizationForm.FormD).EnumerateRunes())
        {
            if (Rune.GetUnicodeCategory(rune) == UnicodeCategory.NonSpacingMark) continue;
            if (Rune.IsLetter(rune) || Rune.IsNumber(rune))
            {
                if (scalarCount == 0) startsWithDigit = Rune.IsDigit(rune);
                word.Append(Rune.ToLowerInvariant(rune).ToString());
                scalarCount++;
            }
            else Flush();
        }
        Flush();
        return terms.ToArray();

        void Flush()
        {
            if (scalarCount > 1 || startsWithDigit) terms.Add(word.ToString());
            word.Clear();
            scalarCount = 0;
            startsWithDigit = false;
        }
    }

    public static string OracleText(string query, string language)
    {
        var terms = Terms(query, language);
        return terms.Length == 0 ? "{zzzzzzzz}" : string.Join(" ACCUM ", terms.Select(t => "{" + t + "}"));
    }

    public static double CoverageWeight(IReadOnlyList<string> queryTerms, IReadOnlyDictionary<string, int> documentTerms) =>
        queryTerms.Count > 1 && queryTerms.Count(documentTerms.ContainsKey) == 1 ? .25 : 1;
}
