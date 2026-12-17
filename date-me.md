---
layout: default
title: Date Me
permalink: /date-me/
---

<style>
  .dm-meta { color: var(--muted); font-size: 0.9rem; margin-top: -0.5rem; }
  .dm-toc { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; margin: 1rem 0 1.5rem; font-size: 0.95rem; }
  .dm-card {
    border: 1px solid rgba(255,255,255,0.12); border-radius: 8px;
    background: rgba(255,255,255,0.025); padding: 0.75rem 1.1rem; margin: 1rem 0;
  }
  .dm-stats { display: grid; grid-template-columns: max-content 1fr; gap: 0.35rem 1.25rem; }
  .dm-stats dt { color: var(--muted); }
  .dm-stats dd { margin: 0; }
  .dm-top { display: flex; gap: 1.25rem; align-items: flex-start; margin: 1rem 0; }
  .dm-top > img { width: 170px; height: 220px; object-fit: cover; object-position: center 25%; border-radius: 8px; flex: none; }
  .dm-top > details { flex: 1; margin: 0; }
  .dm-stats-box summary { cursor: pointer; font-size: 1.15rem; font-weight: 650; }
  .dm-stats-box summary::marker { color: var(--accent); }
  .dm-stats-box summary small { color: var(--muted); font-weight: 400; font-size: 0.85rem; margin-left: 0.4rem; }
  .dm-stats-box[open] summary { margin-bottom: 0.75rem; }
  @media (max-width: 560px) { .dm-top { flex-direction: column; } }
  .dm-pair { display: flex; gap: 1.25rem; align-items: flex-start; margin: 0 0 1.1rem; }
  .dm-pair > .dm-text { flex: 1; min-width: 0; }
  .dm-pair > .dm-text > p { margin-top: 0; }
  .dm-side { flex: none; width: 230px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .dm-side img { width: 100%; height: 125px; object-fit: cover; object-position: center 30%; border-radius: 5px; display: block; }
  .dm-side a:only-child, .dm-side a:last-child:nth-child(odd) { grid-column: span 2; }
  .dm-side a:last-child:nth-child(odd) img { height: 140px; }
  .dm-list h3 { font-size: 1.05rem; margin: 1.4rem 0 0.4rem; }
  .dm-list ul { margin-top: 0.3rem; }
  .dm-note { color: var(--muted); font-size: 0.9rem; font-style: italic; margin: 0 0 0.3rem; }
  @media (max-width: 640px) { .dm-pair { flex-direction: column; } .dm-side { width: 100%; grid-template-columns: repeat(4, 1fr); } .dm-side a { grid-column: auto !important; } .dm-side img { height: 110px !important; } }
  .footnotes { font-size: 0.85rem; color: var(--muted); border-top: 1px solid rgba(255,255,255,0.1); margin-top: 1.5rem; padding-top: 0.5rem; }
</style>

<p class="dm-meta">Last endorsed: 14 December 2026 · <a href="mailto:CharlesRW@protonmail.com">Email me</a></p>

<div class="dm-top">
<img src="{{ '/images/date-me/4.jpg' | relative_url }}" alt="Photo of Charles">
<details class="dm-card dm-stats-box">
<summary>Charles R.-W. <small>key stats</small></summary>
<dl class="dm-stats">
  <dt>Gender</dt><dd>Male</dd>
  <dt>Age</dt><dd>27</dd>
  <dt>Height</dt><dd>5′ 9″</dd>
  <dt>Location</dt><dd>Berkeley, California</dd>
  <dt>Job</dt><dd>AI interpretability researcher at Iliad</dd>
  <dt>Education</dt><dd>BSc Mechanical Engineering; MSc Applied Physics; MSc Sustainable Energy Technology</dd>
  <dt>Kids</dt><dd>Have none, do not want</dd>
  <dt>Religion</dt><dd>Atheist</dd>
</dl>
</details>
</div>

<nav class="dm-toc">
  <a href="#about-me">About me</a>
  <a href="#looking-for">What I'm looking for</a>
</nav>

## About me

<div class="dm-pair">
<div class="dm-text" markdown="1">
I value hard work, simplicity, curiosity, and integrity, and I believe in a moral imperative, *sed prudentius*, technologically to eliminate intense involuntary suffering.

I love learning. A lot of my energy goes towards my research in interpretability ("trying to find the right ontology to understand AI models' cognition") — I fucking love it. Next to that, I enjoy learning languages: I can speak (for variously generous interpretations of "speak") Chinese, Latin, and Ancient Greek; Russian is in-progress-ish. Further interests include history, psychopharmacology,[^pharm] anything applied math… At time of writing, I'm reading Emerson's essays.
</div>
<div class="dm-side">
<a href="{{ '/images/date-me/3.jpg' | relative_url }}"><img src="{{ '/images/date-me/3.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
<a href="{{ '/images/date-me/1.jpg' | relative_url }}"><img src="{{ '/images/date-me/1.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
<a href="{{ '/images/date-me/5.jpg' | relative_url }}"><img src="{{ '/images/date-me/5.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
<a href="{{ '/images/date-me/2.jpg' | relative_url }}"><img src="{{ '/images/date-me/2.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
</div>
</div>

<div class="dm-pair">
<div class="dm-text" markdown="1">
I put a lot of effort into optimizing my health, because my default "unoptimized" self is miserable. I have dietary restrictions (hard no on wheat; light no on soy, milk, and sugar), but am happy to go out to eat and talk. I exercise daily and am careful about my sleep. I don't worry much about being "productive", but I am happiest when thinking. I'm extremely non-materialistic, but pragmatic about how I use money.

I have never been on a date or romantically involved before, but definitely want to! On priors, I expect I value romantic love more highly than most people — it is likely good if the same is true of you.
</div>
<div class="dm-side">
<a href="{{ '/images/date-me/7.jpg' | relative_url }}"><img src="{{ '/images/date-me/7.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
<a href="{{ '/images/date-me/6.jpg' | relative_url }}"><img src="{{ '/images/date-me/6.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
<a href="{{ '/images/date-me/8.jpg' | relative_url }}"><img src="{{ '/images/date-me/8.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
</div>
</div>

## What I'm looking for {#looking-for}

<div class="dm-list" markdown="1">

### Requirements for a putative romantic partner

- Cis woman
- Interested in a **monogamous** romantic relationship with sexual intimacy
- Does **not want children**
- Roughly **23–35** years old

### Things I'd like in a girlfriend

<p class="dm-note">(With acknowledgement that no person is a mere confluence of adjectives.)</p>

- Intellectually vibrant, committed to self-growth
- Kind
- Straightforward (I got a bit o' the ol' 'tism woodencha knowit)
- Strength of character / sense of self-authorship
- Cares about living healthily
- Physically attractive
- Lives in the Bay Area

</div>

I tried not to let myself go overboard with the text here. If you're interested, feel free to [send me a message](mailto:CharlesRW@protonmail.com): a few sentences about yourself, and a picture if you're comfortable.

If you know me and know someone who you think might be a good fit, please feel free to pass this document on.

[^pharm]: The boring kind, where I know what an imidazoline receptor is, not the oneness-with-the-universe kind. I don't do any recreational drugs, including alcohol.
