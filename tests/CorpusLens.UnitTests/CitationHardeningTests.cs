using CorpusLens.Core;
using CorpusLens.Infrastructure;

namespace CorpusLens.UnitTests;

public class CitationHardeningTests
{
    [Theory]
    [InlineData("Revelación 21:3-5", 66, "66021003", "66021005")]
    [InlineData("Revelacion 21:3-5", 66, "66021003", "66021005")]
    [InlineData("Apocalipsis 21:3-5", 66, "66021003", "66021005")]
    [InlineData("Apoc. 21:3-5", 66, "66021003", "66021005")]
    [InlineData("Rev. 21:3-5", 66, "66021003", "66021005")]
    [InlineData("Salmo 23:1-4", 19, "19023001", "19023004")]
    [InlineData("Salmos 23:1-4", 19, "19023001", "19023004")]
    [InlineData("Sal. 23:1-4", 19, "19023001", "19023004")]
    [InlineData("¿Qué dice Jn. 3:16-18?", 43, "43003016", "43003018")]
    [InlineData("Please show me John 3:16-18.", 43, "43003016", "43003018")]
    public void ParsesAliasesAndConversationalReferences(string query, int book, string first, string last)
    {
        var citation = Assert.IsType<Citation>(new CitationQueryParser().Parse(query));
        Assert.Equal(book, citation.Book);
        Assert.Equal(first, citation.VerseIds[0]);
        Assert.Equal(last, citation.VerseIds[^1]);
    }

    [Fact]
    public void SpanishRangeLinksUseDeterministicVerseIds()
    {
        var citation = Assert.IsType<Citation>(new CitationQueryParser().Parse("Apocalipsis 21:3-5"));
        var links = BibleLinks.ForRange(citation.Book, citation.Chapter, citation.StartVerse,
            citation.Book, citation.Chapter, citation.EndVerse, "S");
        Assert.Contains("wtlocale=S&bible=66021003-66021005&pub=nwtsty", links.Jw);
        Assert.Contains("/es/wol/b/r4/lp-s/nwtsty/66/21#v=66:21:3-66:21:5", links.Wol);
    }

    [Theory]
    [InlineData("John 3:16-1000")]
    [InlineData("John 3:16extra")]
    [InlineData("John 3:0")]
    public void RejectsInvalidVerseNumbers(string query)
    {
        Assert.Null(new CitationQueryParser().Parse(query));
    }

    [Theory]
    [InlineData("¿Podrías mostrarme qué dice Juan 3:16?", "S", "{juan} ACCUM {3} ACCUM {16}")]
    [InlineData("¡Por favor dime qué dice Salmo 23:1!", "S", "{salmo} ACCUM {23} ACCUM {1}")]
    [InlineData("Please show me what John 3:16 says!", "E", "{john} ACCUM {3} ACCUM {16}")]
    public void LexicalTermsDiscardConversationalWrappers(string query, string language, string expected)
    {
        Assert.Equal(expected, LexicalQuery.OracleText(query, language));
    }
}
