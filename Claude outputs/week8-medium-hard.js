// Week 8 Medium + Hard. Insert in Compass/Atlas: challenges > Add Data > Insert Document (shell syntax).
[
  {
    id: NumberInt('27'),
    title: 'Most Common Word',
    difficulty: 'Medium',
    week: 'Week 8',
    points: NumberInt('20'),
    published: true,
    description: "A study group's chat log is one long message, and you want to know which word comes up the most. Return the **most common word** in `sentence` that isn't in `banned`.\n\n`mostCommonWord(\"Bob hit a ball, the hit BALL flew far after it was hit.\", [\"hit\"])` returns `\"ball\"`. `hit` shows up 3 times, but it's banned, and `ball` beats every other word with 2.\n\n**The rules:**\n\n- A word is a run of the letters `a` to `z`. Everything else (spaces, punctuation, digits, `'`, `-`, `#`, `+`) separates words, so `it's` is the two words `it` and `s`.\n- Upper and lower case count as the same word. Return the word in **lowercase**.\n- `banned` words are skipped, whatever their case.\n- If two words are tied for the most, return the one that appears **first** in the sentence.\n\nThere's always at least one word that isn't banned. A map or dictionary of counts (`HashMap` in Java, `Dictionary` in C#, `dict` in Python) is the tool for this.",
    function: {
      name: 'mostCommonWord',
      params: [
        { name: 'sentence', type: 'string' },
        { name: 'banned', type: 'string[]' }
      ],
      returns: 'string'
    },
    tests: [
      { args: ["The cat and the hat. THE end!", []], expected: "the" },
      { args: ["Bob hit a ball, the hit BALL flew far after it was hit.", ["hit"]], expected: "ball" },
      { args: ["Java, java... PYTHON! python? C#", []], expected: "java" },
      { args: ["apple banana apple banana", []], expected: "apple", hidden: true },
      { args: ["one", []], expected: "one", hidden: true },
      { args: ["Run! run, RUN; walk walk walk walk", ["run"]], expected: "walk", hidden: true },
      { args: ["it's a dog's life", []], expected: "s", hidden: true },
      { args: ["a-b-c a_b_c 123 abc", ["a"]], expected: "b", hidden: true },
      { args: ["   Spaces   everywhere   spaces  ", []], expected: "spaces", hidden: true },
      { args: ["I like C++ and C and C# but I like Java more", ["i", "like"]], expected: "c", hidden: true },
      { args: ["python!  class,  python  debug,  python -  python.  code.  enum.  class.  merge,  class  enum,  code!  test.  enum.  debug!  debug  class -  class  code!  python  enum -  python -  java -  debug -  code.  python,  merge.  merge.  loop -  array.  java,  merge  test!  array.  test -  python!  java!  test!  test  test -  python!  python  loop!  python!  code.  loop.  loop.  java.  debug,  code,  java!  debug  class!  java -  class,  java.  merge.  class.  debug -  debug!  debug  debug  test -  array,  test.  java -  debug,  code,  array.  merge  loop!  array!  code.  python  merge  merge,  java!  class.  debug  python -  python.  enum,  class  debug -  enum,  enum -  debug.  merge.  array.  python  python  enum  debug,  code -  merge  array.  test  merge -  merge,  test,  array -  class -  python  loop -  loop  array.  python!  debug -  class!  array -  loop!  loop  python.  array.  merge!  python!  class -  class -  array -  merge!  class,  enum -  test  loop,  debug.  loop.  debug -  loop!  loop -  loop!  class,  array,  python -  enum,  python -  test,  array.  debug  class  java -  class  java  merge,  loop  debug.  enum!  merge  java -  array  array  debug,  array  python  merge!  python!  array!  debug -  debug -  array.  java,  loop.  java.  debug  test,  debug!  java!  python  code  test,  java -  array!  python -  enum  merge  java,  python!  python.  java,  java.  code.  merge -  loop.  class -  array -  enum!  test,  loop!  enum,  loop.  test -  test!  python -  test.  java.  enum  loop.  code  array -  loop!  class  merge,  code  java.  merge,  class -  merge  array -  code -  array!  debug!  debug.  java,  enum!  merge!  array.  array  java!  code  python -  array.  array.  test,  loop,  loop  enum!  merge!  enum!  loop.  enum.  debug.  enum!  java -  debug!  merge.  array.  merge.  python -  test -  java,  test  debug -  loop,  java.  loop,  debug  code.  python!  array  code  java -  loop!  code  python!  array  class,  code  test -  python.  class  class -  java  java!  merge.  code!  class,  code!  debug.  array,  python  class!  loop!  test!  merge  class,  python,  debug.  java!  python  class!  test -  enum.  merge!  merge,  merge,  enum  python -  array -  java -  python,  class -  python!  java -  loop  enum!  merge,  python -  class  array.  array!  debug  class.  class -  code.  array -  python  code -  test!  array.  merge  merge,  debug  enum!  debug -  code,  python  code!  array.  array.  merge,  enum!  code.  enum -  python -  code -  test.  enum -  enum,  debug -  merge -  java!  loop -  test.  merge  enum -  java!  java!  array -  code.  merge!  debug,  test.  enum!  python.  test  debug!  debug,  class  test  java,  enum!  merge,  python.  python.  code -  array!  debug -  test.  merge  merge  enum!  loop!  debug  python.  class -  enum  java  array,  class.  array -  class -  debug.  enum.  java  java,  enum,  loop -  test,  python -  code!  array  java -  array -  class!  java,  class  merge  java,  debug,  java.  loop -  class  enum!  debug.  enum.  class!  enum,  loop  merge  code -  merge!  class  loop!  code,  merge  test.  code -  code  debug!  java,  array!  test -  array  python,  test,  loop  class  python  debug.  array,  test!  python  array!  test.  test,  merge!  loop,  code!  code -  code -  merge!  test,  loop -  merge,  code,  code -  merge,  array!  enum!  array!  java!  enum.  merge,  test -  array  test!  merge  loop!  test  loop  code -  enum.  merge -  python  code,  test  array!  test,  class -  merge,  enum.  loop.  test -  class.  debug.  test!  class.  test.  merge  test,  python -  java.  class!  python!  test!  test  loop,  class.  test!  enum!  code.  merge,  merge,  array,  java,  python  class -  test,  merge  java!  loop  java.  debug!  debug -  test -  loop  merge,  code  array!  array! ", ["code"]], expected: "merge", hidden: true }
    ]
  },
  {
    id: NumberInt('28'),
    title: 'Fix the Typo',
    difficulty: 'Hard',
    week: 'Week 8',
    points: NumberInt('40'),
    published: true,
    timeLimitSeconds: NumberInt('3'),
    description: "You're building spell-check for the club site. When someone types `kitten` but meant `sitting`, the checker needs to know how far apart the two words are. Return the **fewest single-character edits** that turn `a` into `b`. An edit is one of:\n\n- **insert** a character,\n- **delete** a character, or\n- **replace** one character with another.\n\n`minEdits(\"kitten\", \"sitting\")` returns `3`: replace `k` with `s`, replace `e` with `i`, then insert `g` at the end.\n\nTrying every possible series of edits takes far too long. Instead, work out the answer for every **prefix** of `a` against every prefix of `b`, building a table from the smallest prefixes up. Each cell only needs the three cells above, to the left, and diagonally up-left of it. This technique is called **dynamic programming**.\n\nEither string can be empty, and each is at most 300 lowercase letters. The hidden tests include long strings, so a slow brute-force answer will time out.",
    function: {
      name: 'minEdits',
      params: [
        { name: 'a', type: 'string' },
        { name: 'b', type: 'string' }
      ],
      returns: 'int'
    },
    tests: [
      { args: ["kitten", "sitting"], expected: NumberInt('3') },
      { args: ["flaw", "lawn"], expected: NumberInt('2') },
      { args: ["", "abc"], expected: NumberInt('3') },
      { args: ["abc", "abc"], expected: NumberInt('0'), hidden: true },
      { args: ["intention", "execution"], expected: NumberInt('5'), hidden: true },
      { args: ["a", ""], expected: NumberInt('1'), hidden: true },
      { args: ["", ""], expected: NumberInt('0'), hidden: true },
      { args: ["horse", "ros"], expected: NumberInt('3'), hidden: true },
      { args: ["sunday", "saturday"], expected: NumberInt('3'), hidden: true },
      { args: ["abcdef", "fedcba"], expected: NumberInt('6'), hidden: true },
      { args: ["beabdaaddcdbacedccedbcdaabcbedadcbcccdaaadabbeaadeeebbddaaeccaecaccecdebbaabdcaadecdabcdcddddeadcdcdccddabacaeeabaaaebeddcbaceccdbedcccbdcaaabdebebbeabcddbebdcdedabeadabcdadcaaacbdcadcaeaebdbdbcdedccc", "eccabbdcbaccabdcebeeddbbedccacebedebdaebaaabcebadbdcecdbadddecadbcdcadaaedebcbcbbccbaaecdaeeacabdbbdbecbccaecabeddcebbeeeddbedaeeccbaeeadababbdbcaecaeadbceaadebdccddeccaedbcddebaad"], expected: NumberInt('119'), hidden: true },
      { args: ["dbdecebabbeacaecaebedbcaebbbeeccbbdacbecadbaedabcbcebddaaceddebbeecbaccaedddacdbebedacbbbecaaeadcdedbdcbeddcdeabccecebecceabbbcdeecaabeddabdaebabedbbdbcaccacdceccbaaecbcbcabecbaeeadbbbbcdcaadeaedacadaedececdebcaaebcebacbedddbaabbeebbaeedcaecebdeecceddccaaababbaeeeabbebbddaeceaceaeedaccdbeccdaecbedad", "abdaaddaeabeeeabacebcbbcbccedacacdbcbdbbbaaeebcaceaadcbebabcccdecdecaacbbdacebdaaaddbbadcbbaadcbcabeaeedbadecccbcbacaededdcaacccccaeeedcdbcdbbebaceecdbedbbadeeeeeecbbeebbbcddbbadeeaabaccbacebcdcacebaaebdedecdaeeeabeeabdecceaacdbeadeebbeaaeaacdcabadacecddabbedabbedcabcbbdcebacdadaeecceeccdeddaabecead"], expected: NumberInt('179'), hidden: true }
    ]
  }
]
