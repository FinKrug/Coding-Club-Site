// Week 8 Easy: Module 6 (Constructors, Encapsulation, and Enums)
// Insert in Compass: challenges collection > Add Data > Insert Document,
// switch to the shell-syntax view, and paste the array below.
// Week 8 unlocks Monday, Nov 23 (today), so it's set to published: true.
// Change it to false if you want to hold it back.
[
  {
    id: NumberInt('26'),
    title: 'Coffee Order',
    difficulty: 'Easy',
    week: 'Week 8',
    points: NumberInt('10'),
    published: true,
    description: "The club is opening a coffee cart, and the register needs to price each order. A drink comes in one of three sizes, and customers can add extra espresso shots:\n\n| Size | Price |\n|---|---|\n| `SMALL` | 300 cents |\n| `MEDIUM` | 375 cents |\n| `LARGE` | 450 cents |\n\nEach extra shot costs **75 cents**. Return the order's total in cents. `orderTotal(\"MEDIUM\", 1)` returns `450` (375 + 75).\n\n**Build it the Module 6 way:**\n\n1. Make an **enum** called `Size` with `SMALL`, `MEDIUM` and `LARGE`, where each size knows its own price. In Java, give the enum a constructor and a `getCents()` method: `SMALL(300), MEDIUM(375), LARGE(450);`. In C#, use `enum Size { SMALL = 300, MEDIUM = 375, LARGE = 450 }`. In Python, use `class Size(Enum)` from the `enum` module.\n2. Make an `Order` class with **private** fields for the size and the number of extra shots, set in its **constructor**, and a `getTotal()` method that works out the price.\n3. In `orderTotal`, turn the text into a `Size` (`Size.valueOf(size)` in Java, `(Size)Enum.Parse(typeof(Size), size)` in C#, `Size[size]` in Python), build an `Order`, and return its total.\n\nThe register can make mistakes, and protecting your object's data from them is the point of encapsulation. The **constructor** keeps the shot count valid: anything below 0 becomes 0, and the cart's machine can only pull 4 extra shots, so anything above 4 becomes 4.\n\nThe size is always exactly `SMALL`, `MEDIUM` or `LARGE`. `extraShots` is between -10 and 10.",
    function: {
      name: 'orderTotal',
      params: [
        { name: 'size', type: 'string' },
        { name: 'extraShots', type: 'int' }
      ],
      returns: 'int'
    },
    tests: [
      { args: ['SMALL', NumberInt('0')], expected: NumberInt('300') },
      { args: ['MEDIUM', NumberInt('1')], expected: NumberInt('450') },
      { args: ['LARGE', NumberInt('2')], expected: NumberInt('600') },
      { args: ['LARGE', NumberInt('0')], expected: NumberInt('450'), hidden: true },
      { args: ['SMALL', NumberInt('4')], expected: NumberInt('600'), hidden: true },
      { args: ['MEDIUM', NumberInt('-3')], expected: NumberInt('375'), hidden: true },
      { args: ['SMALL', NumberInt('9')], expected: NumberInt('600'), hidden: true },
      { args: ['LARGE', NumberInt('4')], expected: NumberInt('750'), hidden: true },
      { args: ['MEDIUM', NumberInt('0')], expected: NumberInt('375'), hidden: true },
      { args: ['LARGE', NumberInt('-1')], expected: NumberInt('450'), hidden: true },
      { args: ['SMALL', NumberInt('1')], expected: NumberInt('375'), hidden: true },
      { args: ['MEDIUM', NumberInt('5')], expected: NumberInt('675'), hidden: true }
    ]
  }
]
