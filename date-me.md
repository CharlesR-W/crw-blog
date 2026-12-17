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
  .dm-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin-top: 1rem; }
  .dm-gallery a { display: block; }
  .dm-gallery img { width: 100%; height: 260px; object-fit: cover; object-position: center 30%; border-radius: 6px; display: block; }
  @media (max-width: 500px) { .dm-gallery img { height: 200px; } }
</style>

<p class="dm-meta">Last endorsed: 14 December 2026</p>

<nav class="dm-toc">
  <a href="#contact">Contact</a>
  <a href="#key-stats">Key stats</a>
  <a href="#about-me">About me</a>
  <a href="#requirements">Requirements</a>
  <a href="#nice-to-haves">Nice-to-haves</a>
  <a href="#pictures">Pictures</a>
</nav>

## Contact

<div class="dm-card" markdown="1">
If you're interested, email me: **[Given name] [two initials of family name, no hyphen] at protonmail dot com**
</div>

## Key stats

<dl class="dm-card dm-stats">
  <dt>Name</dt><dd>Charles R.-W.</dd>
  <dt>Gender</dt><dd>Male</dd>
  <dt>Age</dt><dd>27</dd>
  <dt>Height</dt><dd>5′ 9″</dd>
  <dt>Location</dt><dd>Berkeley, California</dd>
  <dt>Job</dt><dd>AI interpretability researcher at Iliad</dd>
  <dt>Education</dt><dd>BSc Mechanical Engineering; MSc Applied Physics; MSc Sustainable Energy Technology</dd>
  <dt>Kids</dt><dd>Have none, do not want</dd>
  <dt>Religion</dt><dd>Atheist</dd>
  <dt>Pictures</dt><dd><a href="#pictures">At the bottom</a>, so those who want to read “unbiased by looks” may do so</dd>
</dl>

## About me

**I love learning.** A lot of my energy goes towards my research in interpretability ("trying to find the right ontology to understand AI models' cognition") — I fucking love it. Next to that, I enjoy learning languages: I can speak (for variously generous interpretations of "speak") **Chinese, Latin, and Ancient Greek**; Russian is in-progress-ish. Further interests include history, psychopharmacology, anything applied math… At time of writing, I'm reading Emerson's essays.

**I put a lot of effort into my health**, because my default "unoptimized" self is miserable. I have dietary restrictions (hard no on wheat; light no on soy, milk, and sugar), but am happy to go out to eat and talk. I exercise daily and am careful about my sleep. I don't worry much about being "productive", but I am happiest when thinking — I don't much like TV or movies. I'm extremely non-materialistic, but pragmatic about how I use money.

**I have never been on a date or romantically involved before**, but definitely want to! On priors, I expect I value romantic love more highly than most people — it is likely good if the same is true of you.

## Requirements

<div class="dm-card" markdown="1">
- Cis woman
- Interested in a **monogamous** romantic relationship with sexual intimacy
- Does **not want children**
- Roughly **23–35** years old
</div>

## Nice-to-haves

*(With acknowledgement that no person is a mere confluence of adjectives.)*

<div class="dm-card" markdown="1">
- Intellectually vibrant, committed to self-growth
- Kind
- Straightforward (I got a bit o' the ol' 'tism woodencha knowit)
- Strength of character / sense of self-authorship
- Cares about living healthily
- Physically attractive
</div>

I tried not to let myself go overboard with the text here. Should you find yourself interested, please feel free to [send me an email](#contact) and we can share a coffee.

## Pictures

<div class="dm-gallery">
{% for i in (1..8) %}
  <a href="{{ '/images/date-me/' | append: i | append: '.jpg' | relative_url }}"><img src="{{ '/images/date-me/' | append: i | append: '.jpg' | relative_url }}" alt="Photo of Charles" loading="lazy"></a>
{% endfor %}
</div>
