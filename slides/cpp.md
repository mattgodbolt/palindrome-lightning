## How a TV reads an angle

<div class="scene wide" data-scene="demod" data-viewbox="0 0 1600 780"></div>

Notes:
Inside that PAL decoder box. The colour arrives as a wiggle, four and a half million times a
second. What angle is that? You can't read an angle off something spinning that fast. So the TV
spins its own dot, in step with the burst, and looks at its shadows: the real part is a cos wave,
the imaginary part a sin. Multiply the colour by each. The result is still wiggly, but lopsided:
one sits low, one sits high. Average them, that's just a low-pass filter, and the wiggle goes,
leaving two numbers: U and V. Plot them and there's our arrow from before, and our skin tone.
Riding along with the TV's dot, the colour stands still. And if the signal picks up a phase error,
say that reflection off a building, the wiggle slides, the arrow turns, and the colour's wrong.
That's the real loop from PALindrome, by the way. So everything hangs on that dot.

---

## Spinning the dot, in C++

<div class="scene wide" data-scene="phasor" data-viewbox="0 0 1600 780"></div>

Notes:
So how do you spin a dot? A complex number of length one, multiplied by a fixed step every
sample. One multiply, one step round. Here's what `z times step` compiles to. The finite maths, and
then a compare, a jump-if-NaN, and a call to `__muldc3`, because std::complex has to get
infinities right. My numbers are never infinite, so I wrote the multiply out by hand: same maths,
no branch, no call. Then the other problem: every multiply rounds a little, and the length creeps
away from one. Exaggerated hugely here. So every 1024 samples, divide by the length and put it
back on the circle. Marked unlikely, because it is. Drift off the circle and every colour on
screen goes with it.

---

## One pipeline, two ways

<div class="scene wide" data-scene="pipeline" data-viewbox="0 0 1600 820"></div>

Notes:
The decoder is three stages: read the radio and filter it, decode sync and colour, and paint the
phosphor. You describe that once, to `pipe::run`. Run it without threads and each block goes
through all three stages, one after another. Run it threaded and each stage gets its own thread:
while one block is being painted the next is being decoded and the one after that is being read.
Same work, done sooner. Under the hood that's senders and receivers, stdexec: each block is a
little sender chain that hops from one stage's thread to the next with `continues_on`. And the
picture is identical, bit for bit, threaded or not. That's a test, not a hope.

---

## std::simd, a teaser

<div class="scene wide" data-scene="simd" data-viewbox="0 0 1600 820"></div>

Notes:
The front end filters the radio signal and throws away every other sample. Eight outputs at a
time, each one wanting every other input sample. Here's how that's written today: AVX2 intrinsics,
and most of it is the shuffle to pick out every other sample. x86 only. Here it is in C++26
std::simd: "every other sample" is a lambda, `2 times i`, and GCC 16 turns it into a couple of
permutes and an FMA, much like the hand-written version. Portable! Well: to x86, for now. GCC's ARM build doesn't have it yet,
libc++ doesn't have it at all, and the maths functions aren't there. So the intrinsics stay, for
now, with a comment saying they exist to be deleted.
