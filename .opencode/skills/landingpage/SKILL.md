---
name: landingpage
description: Create distinctive, high-converting landing pages that combine proven conversion elements with exceptional design quality. Build beautiful, memorable landing pages using Next.js 14+ and ShadCN UI that avoid generic AI aesthetics while following the 11 essential elements framework.
---

# Landing Page Guide V2

## Overview

This skill enables creation of **distinctive, high-converting landing pages** that combine:
- **Proven Conversion Framework**: 11 essential elements from DESIGNNAS for high conversion rates
- **Exceptional Design Quality**: Bold aesthetic choices that create unforgettable brand experiences
- **Production-Ready Code**: Next.js 14+ with ShadCN UI, TypeScript, and performance optimization

**Philosophy**: A landing page must convert visitors AND make them remember your brand. Generic, template-looking pages fail at both. This skill ensures your landing pages are functionally effective and visually extraordinary.

## When to Use This Skill

Use this skill when users request:
- Creation of landing pages, marketing pages, or product pages
- Next.js or React-based promotional websites
- Pages that need to convert visitors into customers AND stand out visually
- Professional marketing pages with exceptional design quality
- Landing pages that avoid generic "template" aesthetics
- Brand experiences that are both conversion-optimized and memorable

## Design Thinking: Before You Code

Before implementing any landing page, commit to a **BOLD aesthetic direction** that aligns with the brand and product:

### 1. Understand Context
- **Purpose**: What problem does this product solve? Who is the target audience?
- **Brand Personality**: Is this brand playful, professional, luxury, minimalist, bold, technical?
- **Industry**: What visual language does this industry expect (or should we break)?
- **Differentiation**: What makes this brand unforgettable? What is the ONE thing visitors will remember?

### 2. Choose an Aesthetic Direction

Pick an extreme direction and commit fully. Examples:

**Minimalist & Refined**
- Brutally clean layouts, generous whitespace
- Sophisticated typography with large scale contrasts
- Monochromatic or limited color palette (2-3 colors max)
- Subtle micro-interactions, elegant transitions
- Examples: Luxury products, professional services, premium SaaS

**Bold & Maximalist**
- Rich, complex visual layers
- Dynamic animations and scroll effects
- Gradient meshes, textures, and overlapping elements
- Vibrant color palettes with high contrast
- Examples: Creative agencies, entertainment, youth brands

**Retro-Futuristic**
- Nostalgic elements with modern execution
- Geometric patterns, neon accents
- Glitch effects, scanlines, grain textures
- Monospace or display fonts with character
- Examples: Gaming, tech startups, creative tools

**Organic & Natural**
- Soft, flowing shapes and gradients
- Nature-inspired colors (earth tones, pastels)
- Smooth animations mimicking natural motion
- Rounded corners, soft shadows
- Examples: Wellness, sustainability, food

**Editorial & Magazine**
- Strong typographic hierarchy
- Grid-breaking asymmetric layouts
- Large, impactful imagery
- Bold use of whitespace and negative space
- Examples: Content platforms, media, education

**Brutalist & Raw**
- Unconventional layouts, intentional "ugly"
- System fonts or deliberately basic typography
- High contrast, limited color
- Minimal or no animations
- Examples: Art, fashion, anti-establishment brands

**CRITICAL**: Choose ONE clear direction. Bold maximalism and refined minimalism both work - the key is **intentionality**, not intensity. Execute your chosen direction with precision and consistency across all 11 elements.

### 3. Define Your Design System

Before coding, define these core decisions:

**Typography Choices**
- **Display Font**: Choose something distinctive and memorable (NOT Inter, Roboto, Arial, or system fonts)
  - Consider: Space Grotesk, Clash Display, Cabinet Grotesk, Syne, DM Serif Display, Zodiak, Fraunces, Archivo Black, Unbounded, Outfit
  - Or use Google Fonts wisely: Playfair Display, Crimson Pro, Libre Baskerville, Epilogue, Plus Jakarta Sans
  - **NEVER** converge on common choices - vary fonts across different projects
- **Body Font**: Refined, readable choice that complements display font
  - Consider: DM Sans, General Sans, Switzer, Geist, Manrope, Karla, Work Sans
- **Scale**: Establish clear hierarchy (e.g., H1: 4rem, H2: 3rem, H3: 2rem, Body: 1rem)

**Color Palette**
- **Dominant Color**: Your primary brand color (60% usage)
- **Accent Color**: High-contrast color for CTAs (10% usage)
- **Neutral Palette**: Grays or earth tones (30% usage)
- **Background Strategy**: Solid, gradient, texture, or pattern?
- Define as CSS variables for consistency

**Motion Strategy**
- **Page Load**: Staggered reveals with animation-delay for hero elements
- **Scroll Interactions**: Fade-ups, parallax, or scroll-triggered animations?
- **Hover States**: Subtle scale, color shift, or dramatic transformations?
- **CTA Animations**: How do buttons attract attention without being annoying?

**Spatial Approach**
- **Layout Style**: Centered and symmetric? Asymmetric and dynamic? Grid-breaking?
- **Spacing System**: Tight and dense? Generous and airy?
- **Section Flow**: Traditional stacked? Diagonal? Overlapping?
## The 11 Essential Elements Framework

Every effective landing page must include these 11 essential elements. These are based on DESIGNNAS proven framework for high-converting landing pages.

**Each element has TWO requirements:**
1. **Functional requirement** (for conversion) - Must be included
2. **Design excellence** (for memorability) - Must be distinctive and beautiful

### Element-by-Element Design Guide

#### 1. URL with Keywords
**Functional**: SEO-optimized, descriptive URL structure
**Design**: N/A (SEO-focused)

#### 2. Company Logo (Header)
**Functional**: Brand identity placed prominently (top-left)
**Design Excellence**:
- Consider animated logo on page load
- Sticky header with smooth scroll transitions
- Logo mark variation for different scroll states
- Header background: transparent to solid with backdrop blur
- Navigation typography that matches your display font choice

#### 3. SEO-Optimized Title and Subtitle (Hero)
**Functional**: Clear value proposition with keywords
**Design Excellence**:
- **Typography**: Make this MASSIVE and unforgettable (4rem-6rem+)
- Use your distinctive display font here
- Consider gradient text, outlined text, or text shadows for impact
- Animate title words with staggered fade-in (animation-delay)
- Subtitle should be 50% the size of title, different weight or font
- Add visual rhythm with line breaks and spacing

#### 4. Primary CTA (Hero)
**Functional**: Main call-to-action button in hero section
**Design Excellence**:
- Make it IMPOSSIBLE to miss: size, color contrast, position
- Avoid boring rectangles: consider pill shapes, unique borders, or geometric shapes
- Add micro-interactions: hover scale, shadow expansion, color shift
- Consider dual CTAs with primary/secondary hierarchy
- Entrance animation that draws the eye (delay after title)
- Add visual cues: arrows, icons, or pulsing effects

#### 5. Social Proof (Hero)
**Functional**: Reviews, ratings, user statistics
**Design Excellence**:
- Numbers should be HUGE and animated on load (count-up effect)
- Statistics cards with gradient backgrounds or subtle borders
- Customer avatars in overlapping circles
- Star ratings with custom styling (not default yellow stars)
- "As featured in" logos with proper spacing and opacity treatment
- Consider rotating testimonials or animated social proof carousel

#### 6. Images or Videos (Media Section)
**Functional**: Visual demonstration of product/service
**Design Excellence**:
- **CRITICAL**: Never use placeholder or generic images
- Product screenshots with device mockups (laptop/phone frames)
- Add depth: shadows, reflections, 3D tilt effects
- Consider: Floating screenshots, parallax scroll effects, video backgrounds
- Image reveal animations on scroll (fade-up, slide-in)
- For videos: Custom play button design, ambient background glow
- Grid layouts: Asymmetric, overlapping, or bento box style

#### 7. Core Benefits/Features
**Functional**: 3-6 key advantages with icons
**Design Excellence**:
- **Icons**: Custom designed or carefully selected (NOT generic line icons)
- Consider: Gradient fills, animated icons on hover, 3D-style illustrations
- Card design variations: glassmorphism, neumorphism, gradient borders, subtle shadows
- Staggered animation as user scrolls to this section
- Asymmetric layout instead of boring 3-column grid
- Background elements: subtle patterns, gradients, or decorative shapes
- Typography: Feature titles in your display font, bold and prominent

#### 8. Customer Testimonials
**Functional**: 4-6 authentic reviews with photos
**Design Excellence**:
- Photo treatment: Circular avatars with gradient borders or unique shapes
- Card backgrounds: Subtle gradients, frosted glass, or elevated shadows
- Quote marks: Oversized, decorative, or custom styled
- Layout: Masonry grid, carousel, or staggered vertical
- Rating stars: Custom colors matching brand palette
- Hover effects: Lift up, expand, or glow
- Customer names and titles: Refined typography

#### 9. FAQ Section
**Functional**: 5-10 common questions with accordion UI
**Design Excellence**:
- Accordion animations: Smooth expand/collapse with easing
- Icons: Custom chevrons or plus/minus signs with rotation
- Hover states on questions
- Typography: Questions in bold or different font weight
- Consider: Two-column layout on desktop, side-by-side Q and A pairs
- Background: Subtle color shift from previous section
- Spacing: Generous padding inside accordion items

#### 10. Final CTA
**Functional**: Bottom call-to-action for second chance conversion
**Design Excellence**:
- **Make it a HERO moment**: This is the last chance
- Full-width section with dramatic background (gradient, pattern, or color)
- CTA button even BIGGER than hero CTA
- Add urgency: Countdown timers, limited spots, scarcity indicators
- Surround with compelling copy and micro-benefits
- Animation: Parallax background, floating elements, or scroll-triggered effects
- Consider: Email input + button combo for newsletter/waitlist

#### 11. Contact Information/Legal Pages (Footer)
**Functional**: Footer with complete information, legal links
**Design Excellence**:
- Multi-column layout with clear information hierarchy
- Social icons: Hover effects (color shift, scale, or rotate)
- Newsletter signup: Styled input with inline button
- Typography: Smaller but still readable (14-16px)
- Background: Darker than body or distinct color
- Separator from content: Subtle gradient line or decorative divider
- Bottom bar: Copyright and legal links with proper spacing

**Critical:** All 11 elements must be included in every landing page. No exceptions.

For detailed explanations of each element, refer to references/11-essential-elements.md.
## Design Aesthetics Guidelines

### Typography Excellence
- **NEVER** use generic fonts: Inter, Roboto, Arial, Helvetica, system-ui
- **Display fonts** should be distinctive and memorable
- **Pair wisely**: Display font for headings + refined body font for text
- **Scale dramatically**: Create clear hierarchy with size jumps (not subtle differences)
- **Letter spacing**: Adjust for display fonts (often needs tighter tracking)
- **Line height**: Display = 1.1-1.2, Body = 1.6-1.8

### Color and Visual Coherence
- **Define CSS variables** for all colors (maintain consistency)
- **Dominant color** should appear throughout (not just CTAs)
- **Accent colors** must have sufficient contrast for accessibility (WCAG AA minimum)
- **Avoid**: Purple gradients on white (overused AI aesthetic)
- **Backgrounds**: Create atmosphere with gradients, meshes, patterns, or textures
  - Gradient meshes: Multi-color smooth gradients
  - Noise textures: Subtle grain for depth
  - Geometric patterns: Dots, lines, or shapes at low opacity
  - Layered transparencies: Overlapping colored sections

### Motion and Animation
- **Page load**: One well-orchestrated entrance with staggered reveals
  - Hero title words fade in sequentially (animation-delay: 0ms, 100ms, 200ms)
  - Subtitle follows (delay: 300ms)
  - CTA appears last (delay: 500ms) with emphasis
- **Scroll animations**: Sections fade up as they enter viewport
  - Use Intersection Observer API or Framer Motion scroll triggers
  - Cards stagger in (each with incremental delay)
- **Hover states**: Surprise and delight
  - Buttons: Scale up, shadow expand, color shift
  - Cards: Lift effect with shadow
  - Images: Subtle zoom or parallax
- **Performance**: Prefer CSS animations over JavaScript
  - Use transform and opacity (GPU-accelerated)
  - Avoid animating width, height, top, left

### Spatial Composition and Layout
- **Break the grid**: Do not default to centered, symmetric layouts
- **Asymmetry**: One side larger text, other side visual
- **Overlapping elements**: Layer sections for depth
- **Diagonal flow**: Angled dividers between sections
- **Generous whitespace** OR controlled density (pick one and commit)
- **Z-axis thinking**: Use shadows, blur, and layering for depth

### AVOID Generic AI Aesthetics

DON'T:
- Inter/Roboto/Arial fonts
- Purple gradients on white backgrounds
- Perfectly centered, symmetric layouts every time
- Generic line icons
- Default yellow star ratings
- Boring rectangular buttons with no personality
- White background with no visual interest
- Cookie-cutter three-column feature grids
- Stock photos of people pointing at laptops

DO:
- Choose distinctive fonts that match brand personality
- Commit to a unique color palette (not always purple!)
- Create unexpected layouts with asymmetry
- Design or select characterful icons
- Custom-style all UI elements to match aesthetic
- Add background textures, gradients, or patterns
- Vary layouts across sections
- Use product screenshots, custom illustrations, or authentic photography

## Technology Stack Requirements

Always use: Next.js 14+ with App Router, TypeScript, Tailwind CSS, ShadCN UI, Framer Motion (optional).

Install components before creating any landing page:

```bash
npx shadcn-ui@latest add button
npx shadcn-ui@latest add card
npx shadcn-ui@latest add accordion
npx shadcn-ui@latest add badge
npx shadcn-ui@latest add avatar
npx shadcn-ui@latest add separator
npx shadcn-ui@latest add input
```

**IMPORTANT**: ShadCN components are STARTING POINTS, not final designs. Customize heavily: modify default styles, add custom variants in Tailwind config, override with className props, create wrapper components for brand-specific styling.

Why ShadCN UI: accessible (WCAG-compliant), customizable with Tailwind, type-safe TypeScript, minimal bundle (copy only what you need), you own the code.

## Project Structure

```text
landing-page/
  app/layout.tsx
  app/page.tsx
  app/globals.css
  components/Header.tsx
  components/Hero.tsx
  components/MediaSection.tsx
  components/Benefits.tsx
  components/Testimonials.tsx
  components/FAQ.tsx
  components/FinalCTA.tsx
  components/Footer.tsx
  public/images/
  package.json
```
## Implementation Workflow

### Step 1: Design First (CRITICAL)
Before writing ANY code: understand brand/audience/purpose, choose aesthetic direction (minimalist, maximalist, retro, organic, editorial, brutalist), define design system (display + body fonts, colors, motion, spatial). Document decisions in comments at top of main component.

### Step 2: Setup Design System (CSS Variables)
Create globals.css with fonts, colors, spacing, animation timing as CSS variables; extend tailwind.config.ts fontFamily/colors from those variables. Display font for h1-h6, body font for body.

### Step 3: Setup Metadata (SEO)
Configure title, description, keywords, openGraph in layout.tsx/page.tsx. One H1 only, keywords in H1/H2/first paragraph, alt text on images, OG image.

### Step 4: Create Components
Build in order: Header (sticky, transparent to blur), Hero (MASSIVE type, staggered animation, bold CTA), MediaSection (device mockups, depth, parallax), Benefits (asymmetric, custom icons, scroll stagger), Testimonials (styled cards, gradient-border avatars), FAQ (smooth accordion), FinalCTA (dramatic full-width, bigger CTA, urgency), Footer (multi-column, refined).

### Step 5: Customize ShadCN Components
Map sections to ShadCN Button/Card/Accordion/Badge/Avatar/Separator/Input and customize heavily via className (e.g. pill CTA with shadow/scale hover; gradient-border cards with lift hover).

### Step 6: Implement Animations
Hero staggered fade-in via animation-delay; scroll reveals via Intersection Observer or Framer Motion; hover scale/shadow/color; prefer transform/opacity; always respect prefers-reduced-motion.

### Step 7: Responsive Design
Mobile-first sm/md/lg/xl; stack on mobile, side-by-side on desktop; min 44px touch targets; min 16px base font; keep design system consistent across breakpoints.

### Step 8: Optimize Performance
Next.js Image everywhere (priority for hero, lazy below fold); WebP; font-display swap; CSS over JS animation; tree-shake ShadCN; target LCP < 2.5s.

### Step 9: Ensure Accessibility
Semantic header/main/section/footer; ARIA labels on icon buttons; keyboard nav; alt text; WCAG AA contrast (4.5:1 text); reduced-motion support.

## Component Examples
For complete production-ready ShadCN implementations (Hero with Button/Badge/Image, Benefits with Card, Testimonials with Avatar/Card, FAQ with Accordion, Final CTA, Footer with Separator), refer to references/component-examples.md.

## Validation Checklist

Design Quality: aesthetic direction executed consistently; distinctive display font (NOT Inter/Roboto/Arial); dramatic type scale; cohesive CSS-variable palette; non-plain background (texture/gradient/pattern); staggered load + scroll reveals; unique composition; heavily customized ShadCN; passes "does this look AI-generated?" test.

11 Elements: URL with keywords; logo top-left animated; MASSIVE SEO hero title/subtitle; hero primary CTA unmissable; social proof animated; media with depth (no placeholders); 3-6 benefits with custom icons + unique layout; 4-6 testimonials styled; 5-10 FAQ accordion; dramatic full-width final CTA; multi-column footer with contact/legal.

Technical: Next.js 14+ App Router; TypeScript; Tailwind; ShadCN installed + customized; SEO metadata + OG; optimized images; responsive mobile-first; WCAG AA; performant; reduced-motion.

Final Polish: fonts load; contrast tested; mobile/tablet/desktop tested; keyboard nav works; delightful hovers; no Lorem Ipsum; memorable brand.

## Best Practices

- Design-first: document aesthetic direction before coding; conversions come from trust = professionalism + distinctiveness.
- Content: benefit-focused copy, action CTAs (verb + benefit), scannable headings, specific numbers, authentic testimonials; match tone to aesthetic.
- Typography: never compromise (80% of design); display fonts at 4rem+; consistent line heights; strategic weights; test on devices; load only used weights.
- Color: all colors as CSS variables; primary in 3-4 places; sparing high-contrast accent; near-black (#1a1a1a) text, not pure black; mind color psychology.
- Animation: less is more; animation-delay rhythm; cubic-bezier(0.4,0,0.2,1); test on 60Hz/120Hz; never distract from CTAs.
- SEO: natural keywords; proper H1-H3; descriptive alts; Core Web Vitals; compelling meta; business/product schema.
- Conversion: primary CTA above fold; dramatic final CTA; minimal form fields; trust signals; contrasting CTA color; test copy variants; urgency/scarcity; human faces in testimonials.
- Performance: WebP + sizing + lazy loading; font-display swap; minimal JS; dynamic imports; prefetch critical resources.
## Common Patterns and Aesthetic Recommendations

- SaaS: free-trial CTA, feature comparisons, pricing clarity, security badges. Minimalist/professional or tech-forward or bold/confident. Avoid generic blue gradients + coffee-shop laptop stock.
- E-commerce: product images, pricing, shipping/returns, urgency. Luxury (serif, monochrome, airy) or energetic (bold, playful) or natural (earth tones, organic). Avoid clutter.
- Service/Agency: portfolio/case studies, process, team, contact form. Creative/asymmetric or editorial or minimalist-portfolio. Avoid generic professional templates.
- Event/Webinar: date/time prominence, speakers, agenda, registration, countdown. Exciting/dynamic or professional or community/warm. Avoid boring bullet agendas.
- Mobile App: store badges, device-frame screenshots, features, demo video. Sleek/3D-tilt or playful/illustrated or screenshot-forward. Avoid tiny screenshots.

## Resources
- references/11-essential-elements.md: in-depth explanation of each element with principles, tips, examples.
- references/component-examples.md: complete production-ready ShadCN component code for all major sections.

## Notes and Philosophy

1. Conversion + Memorability: must both convert and be memorable.
2. Intentional Design: every aesthetic choice deliberate, not default.
3. No Generic AI Aesthetics: avoid the forgettable AI look.
4. Design System First: fonts/colors/motion before coding.
5. Customize Everything: ShadCN is a starting point, not the final design.

Framework origins: 11 Essential Elements from DESIGNNAS conversion framework + high-quality frontend design practices for design excellence.

Adapt to brand/audience; A/B test conversion; balance optimization with expression; when in doubt, be bold.

Success metrics - conversion: CTA click-through, form rate, scroll depth, bounce/time. Brand: design feedback, social shares, recall, differentiation.

Every landing page is an unforgettable first impression. The 11 elements ensure conversions. Exceptional design ensures they remember your brand. Never sacrifice one for the other. **The best landing pages convert AND inspire.**
