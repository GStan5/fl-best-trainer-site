#!/usr/bin/env python3
"""Build public/downloads/independent-for-life-guide.pdf.

Added 2026-12-21 (guide fix pass). The delivered PDF was produced by
WeasyPrint, but its HTML source exists nowhere in this repo or the
workspace — the PDF was the only artifact. This script is now the
guide's source of record: the full text lives here, and the PDF is
regenerated from it. Content corrections in this build (2026-12-21,
per the guide audit): counted-tempo prescriptions replaced with
Gavin's real cue; guaranteed-outcome promise rewritten to the
prove-it framing; the unsourced 1–2% muscle-loss figure cut; the
Starter pitch corrected to adopted pricing ($149 plan-only; $37 =
first premium month with Starter free) and marked not-yet-on-sale;
"we/us" voice slips fixed to Gavin's "I"; the PAR-Q+ (2024) health
check added before the plan (published questions, adopted medical
package 2026-12-09). The Day-1 chair-assisted squat default and the
"email us your numbers" block are UNCHANGED — both are flagged for
Gavin's own ruling.

Run: python3 scripts/build-guide-pdf.py
Requires: fpdf2 (pip install fpdf2), DejaVu fonts.
"""
from fpdf import FPDF

OUT = "public/downloads/independent-for-life-guide.pdf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"


class Guide(FPDF):
    def footer(self):
        if self.page_no() == 1:
            return
        self.set_y(-15)
        self.set_font("sans", "", 8)
        self.set_text_color(120, 120, 120)
        self.cell(0, 10, f"Independent for Life — FL Best Trainer LLC    ·    Page {self.page_no()}", align="R")


pdf = Guide("P", "mm", "Letter")
pdf.add_font("sans", "", SANS)
pdf.add_font("sans", "B", SANS_B)
pdf.add_font("serif", "", SERIF)
pdf.set_margins(22, 20, 22)
pdf.set_auto_page_break(True, 20)

BODY = 10.5
LH = 5.6


def h1(text):
    pdf.ln(4)
    pdf.set_font("sans", "B", 15)
    pdf.set_text_color(20, 20, 20)
    pdf.multi_cell(0, 7.5, text)
    pdf.ln(1.5)


def h2(text):
    pdf.ln(2.5)
    pdf.set_font("sans", "B", 12)
    pdf.multi_cell(0, 6.5, text)
    pdf.ln(1)


def p(text):
    pdf.set_font("sans", "", BODY)
    pdf.set_text_color(30, 30, 30)
    pdf.multi_cell(0, LH, text, markdown=True)
    pdf.ln(1.6)


def li(text):
    pdf.set_font("sans", "", BODY)
    pdf.set_text_color(30, 30, 30)
    x = pdf.get_x()
    pdf.cell(6, LH, "•")
    pdf.multi_cell(0, LH, text, markdown=True)
    pdf.ln(1.2)


def cue(label, text):
    pdf.set_font("sans", "", BODY)
    pdf.set_text_color(30, 30, 30)
    pdf.set_x(28)
    pdf.multi_cell(0, LH, f"**{label}**  {text}", markdown=True)
    pdf.ln(1)


def numbered(n, text):
    pdf.set_font("sans", "", BODY)
    pdf.set_text_color(30, 30, 30)
    pdf.cell(8, LH, f"{n}.")
    pdf.multi_cell(0, LH, text, markdown=True)
    pdf.ln(1.2)


# ---------------------------------------------------------------- title
pdf.add_page()
pdf.ln(38)
pdf.set_font("sans", "B", 13)
pdf.set_text_color(90, 90, 90)
pdf.cell(0, 8, "F L   B E S T   T R A I N E R   L L C", align="C", new_x="LMARGIN", new_y="NEXT")
pdf.ln(14)
pdf.set_font("sans", "B", 30)
pdf.set_text_color(15, 15, 15)
pdf.cell(0, 13, "Independent for Life", align="C", new_x="LMARGIN", new_y="NEXT")
pdf.ln(4)
pdf.set_font("sans", "", 15)
pdf.set_text_color(50, 50, 50)
pdf.multi_cell(0, 8, "The 7-Day Starter Guide to Steadier Balance and\nEveryday Strength", align="C")
pdf.ln(16)
pdf.set_font("sans", "", 12)
pdf.cell(0, 7, "By Gavin Stanifer, NASM Certified Personal Trainer", align="C", new_x="LMARGIN", new_y="NEXT")
pdf.ln(2)
pdf.set_font("sans", "B", 12)
pdf.cell(0, 7, "FLBestTrainer.com", align="C", new_x="LMARGIN", new_y="NEXT")

# ---------------------------------------------------------------- p2
pdf.add_page()
h1("The promise (read this first)")
p("This guide solves exactly one problem: feeling unsteady and weaker than you used to be in everyday life — on stairs, getting out of a chair, carrying groceries, catching yourself when you trip.")
p("Do the 10–15 minute sessions for 7 days. On Day 1 you test yourself — how long you can stand on one leg, and how many times you can get out of a chair in 30 seconds. On Day 7 you test again, the exact same way. That's the point of the week: your own two sets of numbers, side by side, so you can see what 7 days of this work does. Small, honest, and yours.")
p("**Who this is for:** adults 50+ who want to get stronger safely, at home, with no gym and no experience. If you already train regularly, this will feel easy — it's supposed to. It's a starting line, not a finish line.")
p("**What you need:** a sturdy chair (no wheels), a clear wall, and two water bottles — dumbbells work too if you already own them. That's it to start.")

h1("Safety first — non-negotiable")
numbered(1, "Check with your doctor first if you have a heart condition, uncontrolled blood pressure, dizziness, joint replacements, osteoporosis, or anything that makes you unsure. Bring them the checklist on the last page — it takes 60 seconds.")
numbered(2, "Pain is a stop sign, not a suggestion. Muscle effort is fine. Sharp pain, chest pain, or dizziness means stop immediately.")
numbered(3, "Use the chair. Every standing exercise in this guide has a chair-supported version. There is no prize for doing it unsupported on day one.")
numbered(4, "Breathe. Exhale on the effort (standing up, pushing away), inhale on the easy part. Never hold your breath and strain — especially if you have high blood pressure.")
numbered(5, "If you're unsure about anything, ask. Guessing with your body is how people get hurt.")

h1("Before you start — the health check (PAR-Q+)")
p("These are the seven questions of the PAR-Q+ (2024), the standard health check used before starting an exercise program. Answer each one honestly before Day 1.")
numbered(1, "Has your doctor ever said that you have a heart condition OR high blood pressure?")
numbered(2, "Do you feel pain in your chest at rest, during your daily activities of living, OR when you do physical activity?")
numbered(3, "Do you lose balance because of dizziness OR have you lost consciousness in the last 12 months? (Answer NO if your dizziness was associated with over-breathing, including during vigorous exercise.)")
numbered(4, "Have you ever been diagnosed with another chronic medical condition (other than heart disease or high blood pressure)? Please list the condition(s).")
numbered(5, "Are you currently taking prescribed medications for a chronic medical condition? Please list the condition(s) and medication(s).")
numbered(6, "Do you currently have (or have had within the past 12 months) a bone, joint, or soft tissue (muscle, ligament, or tendon) problem that could be made worse by becoming more physically active?")
numbered(7, "Has your doctor ever said that you should only do medically supervised physical activity?")
p("**If you answered NO to all seven:** you can start. Start slowly and build up gradually.")
p("**If you answered YES to any question:** talk to your doctor before you start, and bring them the checklist on the last page of this guide.")
p("**If you answered YES to question 2 (chest pain), question 3 (dizziness or losing consciousness), or question 7 (medically supervised only):** do not start this program until you have talked to your doctor and they say you can start.")
p("This check is good for 12 months, and it stops being valid if your health changes — if it does, answer the questions again before you train.")

h2("The fine print, in plain words")
p("This guide is general fitness education. It is not medical advice, and it doesn't diagnose or treat any condition. Check with your doctor before you start — especially if you have a medical condition, you've had surgery, or you've had a joint replaced. Do the PAR-Q+ health check above first, and answer it honestly. If anything in this guide causes pain, dizziness, or chest discomfort, stop and get checked out. By using this guide, you take part at your own risk.")

h1("Why this works after 50")
p("After 50, adults steadily lose muscle if they do nothing about it. Balance reactions slow down. Bones thin out. That's the bad news, and it's just biology.")
p("The good news: it's reversible. Muscle responds to resistance at any age. Balance is a skill — it improves with practice, like any skill. Bone density responds to loading. None of this requires a gym, heavy weights, or \"no pain, no gain.\" It requires the right movements, done consistently, with good form.")
p("Form first, always. A perfect bodyweight squat beats a sloppy weighted one. Every exercise in this guide has one key cue that matters most — plus an easier version and a harder version, so wherever you're starting from, there's a version built for you.")
p("**The loading rule (this matters).** Water bottles are your starting weight, not your forever weight. When you can finish every rep with perfect form and feel like you could do 2–3 more clean reps, move up: water bottles → light dumbbells → heavier dumbbells. That's the beauty of weights — the same exercise can challenge you at any level, simply by increasing the load. If you already own dumbbells, use them from Day 1 at whatever weight lets you keep perfect form. The rule never changes: if form breaks, the weight is too heavy.")

h1("Your baseline test (Day 1, 5 minutes)")
p("Do these before anything else. Write down your numbers — you'll retest on Day 7.")
numbered(1, "**Single-leg stand:** Stand near a wall, lift one foot a few inches. Time how long you can stand without grabbing anything (fingertips on the wall are fine to start — note whether you touched). Do both legs.")
numbered(2, "**Sit-to-stand:** Sit in your sturdy chair, arms crossed over your chest. How many times can you stand fully and sit back down in 30 seconds?")
p("**My numbers — Day 1:**")
li("Right leg: _____ seconds (touched wall? Y / N)")
li("Left leg: _____ seconds (touched wall? Y / N)")
li("Sit-to-stand: _____ reps")

# ---------------------------------------------------------------- plan
h1("The 7-day plan (10–15 minutes a day)")
p("Every exercise below lists the key cue (the one thing to think about), make it easier, and make it harder. Start at the standard version. Use the easier version any time form breaks down — that's smart training, not failure.")

h2("Day 1 — Baseline + wake up the legs")
li("Baseline test (above).")
li("**Chair-assisted squats: 2 sets of 8.** Stand in front of your chair, feet hip-width apart, chair touching the backs of your calves. Sit back and down until your buttocks lightly touch the chair, then stand. Don't plop.")
cue("KEY CUE", "sit back like you're finding the chair behind you; knees track over toes, not caving inward.")
cue("COMMON MISTAKE", "knees diving inward or the chest collapsing forward. Think \"chest proud.\"")
cue("MAKE IT EASIER", "hold the back of another chair or a counter for support; sit to a higher surface (a firm cushion on the chair).")
cue("MAKE IT HARDER", "slow down — lower with complete control, pause briefly on the chair, stand up. Focus on the muscles in your legs doing the work.")
cue("SKIP OR MODIFY IF", "deep knee bending is painful — shorten the range (don't sit as low).")
li("**Wall push-ups: 2 sets of 8.** Hands on the wall at shoulder height, step back to arm's length. Bend the elbows, bring the chest toward the wall, press back.")
cue("KEY CUE", "body is one straight line from head to heels — no sagging hips, no piked hips.")
cue("COMMON MISTAKE", "elbows flaring straight out to the sides. Keep them at roughly 45°.")
cue("MAKE IT EASIER", "stand closer to the wall (more upright = easier).")
cue("MAKE IT HARDER", "step the feet farther back.")
cue("SKIP OR MODIFY IF", "shoulder pain when pushing — stay very upright and shorten the range.")

h2("Day 2 — Balance basics")
li("**Weight shifts: 2 minutes, side to side, slow.** Feet hip-width, chair in front of you. Shift all your weight slowly onto one foot — feel it arrive fully — then shift to the other.")
cue("KEY CUE", "feel the weight move fully into each foot before shifting back. Slow is the point.")
cue("MAKE IT EASIER", "both hands on the chair; shift only partway.")
cue("MAKE IT HARDER", "hover your hands just above the chair; bring feet closer together.")
li("**Heel-to-toe stand (near wall): 3 × 20 seconds, each foot forward.** Place one foot directly in front of the other, heel to toe.")
cue("KEY CUE", "eyes forward, not down — your balance follows your gaze.")
cue("MAKE IT EASIER", "fingertips on the wall the whole time; or stand heel-to-instep instead of heel-to-toe (wider = easier).")
cue("MAKE IT HARDER", "hover the hand just off the wall.")
li("**Standing march holding chair: 2 × 10 each leg.** Hands resting on the chair back. Lift one knee, lower with control, alternate. Stand tall.")
cue("KEY CUE", "stand tall — don't lean back as the knee comes up.")
cue("MAKE IT EASIER", "lift the knee only a few inches; grip the chair firmly.")
cue("MAKE IT HARDER", "lift the knee toward hip height; hover hands above the chair.")

h2("Day 3 — Upper body")
li("**Wall push-ups: 3 sets of 10.**")
cue("KEY CUE", "chest toward the wall, elbows at 45°, not flared.")
cue("MAKE IT EASIER", "feet closer to the wall.")
cue("MAKE IT HARDER", "feet farther back; add a 2-second pause at the wall.")
li("**Water-bottle rows: 2 × 10 each arm.** Face your chair, one hand on the seat, opposite foot slightly back, back flat like a tabletop. Hold a water bottle in the free hand, pull it to your ribcage, squeeze, lower slowly.")
cue("KEY CUE", "squeeze the shoulder blade — imagine pinching a pencil between your shoulder blades at the top.")
cue("COMMON MISTAKE", "rounding the lower back or shrugging the shoulder to the ear. Keep the back flat, shoulder away from the ear.")
cue("MAKE IT EASIER", "use a lighter bottle or no weight; smaller range of motion.")
cue("MAKE IT HARDER", "pause 2 seconds at the top of every rep.")
cue("SKIP OR MODIFY IF", "bending forward bothers your back — do it seated, leaning slightly forward with the bottle, same squeeze.")
li("**Overhead press with water bottles, seated: 2 × 10.** Sit tall in your chair, bottles at shoulder height. Press overhead without arching your lower back; lower slowly.")
cue("KEY CUE", "ribs down — don't arch the lower back to get the weight up.")
cue("COMMON MISTAKE", "leaning back to \"help\" the weight up. If you have to lean, the weight is too heavy.")
cue("MAKE IT EASIER", "press one arm at a time; use lighter bottles.")
cue("MAKE IT HARDER", "slow the lowering down — focus on the muscles in your shoulders doing the work, and keep complete control of the bottles the whole way down.")
cue("SKIP OR MODIFY IF", "reaching overhead bothers your shoulders — press only to forehead height, pain-free range only.")
li("**Face pull (band — optional): 2 × 10.** Only if you have a resistance band: loop it at face height (door anchor or sturdy post), step back for light tension, and pull toward your forehead — elbows high and wide, hands finishing beside your ears.")
cue("KEY CUE", "row to your forehead, not your chest.")
cue("MAKE IT EASIER", "step closer (less tension). No band? Skip it without a thought — the rows cover you. This is a shoulder-health bonus.")
cue("BAND CHECK", "tug-test the anchor before you pull; if it pinches inside the shoulder, stop — and with a rotator-cuff history, ask your clinician first.")

h2("Day 4 — Balance progression + core")
li("**Single-leg stand practice: 5 × 20 seconds each leg** (fingertips near wall).")
cue("KEY CUE", "pick one spot on the wall and stare at it.")
cue("MAKE IT EASIER", "keep the toe of the lifted foot lightly touching the floor (\"kickstand\").")
cue("MAKE IT HARDER", "hover the hand an inch off the wall. (Keep your eyes open — always.)")
li("**Dead bugs (modified): 2 × 8 each side.** Lie on your back, arms reaching toward the ceiling, knees bent, feet flat on the floor. Press your lower back into the floor. Slide one heel out along the floor a few inches, bring it back, alternate.")
cue("KEY CUE", "lower back pressed into the floor the entire set. If it lifts or arches, shorten the slide.")
cue("COMMON MISTAKE", "letting the back arch as the leg extends. Smaller slide beats bigger slide with an arched back.")
cue("MAKE IT EASIER", "slide the heel only 2–3 inches; or march in place lying down.")
cue("MAKE IT HARDER", "slide the heel farther out.")
cue("SKIP OR MODIFY IF", "getting down to and up from the floor is difficult — do the standing march instead — hands resting on the chair back, lift one knee at a time, and stand tall the whole set.")
li("**Glute bridges: 2 × 10.** Lie on your back, knees bent, feet flat and hip-width. Press through your heels, lift your hips until knees–hips–shoulders form a straight line. Lower slowly.")
cue("KEY CUE", "squeeze your glutes at the top like you're holding a coin between them.")
cue("COMMON MISTAKE", "overarching the lower back at the top. Hips up, ribs down — a straight line, not a backbend.")
cue("MAKE IT EASIER", "lift halfway.")
cue("MAKE IT HARDER", "pause 3 seconds at the top of every rep.")

h2("Day 5 — Lower body")
li("**Chair-assisted squats: 3 × 10.**")
cue("KEY CUE", "same as Day 1 — slower this time. Focus on the muscles in your legs, and keep complete control the whole way down.")
cue("MAKE IT EASIER", "hold support; higher seat.")
cue("MAKE IT HARDER", "pause 2 seconds sitting lightly on the chair before standing.")
li("**Bottom-stair step-ups (hold the rail): 2 × 8 each leg.** Face the bottom stair, one hand on the rail. Step up, bring the other foot up, step back down with control. All reps on one leg, then switch.")
cue("KEY CUE", "push through the heel of the working leg — don't push off the back foot.")
cue("COMMON MISTAKE", "pushing off the trailing foot, which unloads the working leg. The working leg does the work.")
cue("MAKE IT EASIER", "use a lower platform (a sturdy thick book); keep both hands on support.")
cue("MAKE IT HARDER", "slow the step-down — keep complete control the whole way down; the working leg does the work.")
cue("SKIP OR MODIFY IF", "you've had a knee or hip replacement in the last 12 months — get your surgeon or physical therapist's clearance for step-ups specifically.")
li("**Calf raises holding chair: 2 × 12.** Both hands on the chair back. Rise onto the balls of your feet, pause, lower all the way down.")
cue("KEY CUE", "full range — all the way up, all the way down. No bouncing.")
cue("MAKE IT EASIER", "one hand on the chair; smaller range.")
cue("MAKE IT HARDER", "pause 2 seconds at the top.")

h2("Day 6 — Full circuit, easy")
p("One set of each, moving slowly. This is practice, not a test:")
li("Squats × 8 (use your easier version if today feels heavy)")
li("Wall push-ups × 8")
li("March × 10 per leg")
li("Glute bridges × 8")
li("Single-leg stand × 20 seconds per leg")

h2("Day 7 — Retest")
p("Repeat the baseline test exactly as on Day 1. Same wall, same chair, same effort. Write down the new numbers and compare them with Day 1. That comparison is the whole point — your numbers, not my promises. Imagine what 4 weeks does.")
p("**My numbers — Day 7:**")
li("Right leg: _____ seconds (touched wall? Y / N)")
li("Left leg: _____ seconds (touched wall? Y / N)")
li("Sit-to-stand: _____ reps")

# ---------------------------------------------------------------- traps
h1("The 6 traps (and how this guide starts solving each)")
numbered(1, "**\"I'm afraid of falling.\"** → Balance is trainable. Days 2 and 4 are pure balance practice, and the single-leg stand is your proof it's working. Every balance exercise has a wall or chair version — you are never unprotected.")
numbered(2, "**\"I'll hurt myself lifting.\"** → You don't lift anything heavier than a water bottle this week. Form-first means every rep has one cue, the chair is always there, and every exercise has an easier version. Effort, not strain.")
numbered(3, "**\"My bones are thinning.\"** → Bone responds to loading — bodyweight squats, step-ups, and marching all load the hips and legs where it counts. (Ask your doctor about a bone-density baseline.) Note: I avoid loaded spinal bending in this program — your spine stays neutral in every exercise.")
numbered(4, "**\"Gyms intimidate me.\"** → Everything happens in your living room. No machines, no mirrors, no audience.")
numbered(5, "**\"I can't stay consistent alone.\"** → Seven days, 10–15 minutes, one page per day. Consistency is a design problem — this guide is designed so you can't fail it.")
numbered(6, "**\"My doctor is cautious about exercise.\"** → Good — bring them the checklist below. Doctors love this kind of program because it's conservative, measurable, and progressive.")

# ---------------------------------------------------------------- tracker
h1("Your 7-day tracker (print this page — stick it on the fridge)")
p("One box per day. Check it off when the session is done. Missed a day? Do it the next day — never double up, never restart. Seven checks, that's the whole game.")
rows = [
    ("1", "Baseline test + legs"),
    ("2", "Balance basics"),
    ("3", "Upper body"),
    ("4", "Balance + core"),
    ("5", "Lower body"),
    ("6", "Full circuit (easy)"),
    ("7", "Retest — compare your numbers"),
]
pdf.set_font("sans", "B", 10)
pdf.set_fill_color(235, 235, 235)
pdf.cell(14, 8, " Day", border=1, fill=True)
pdf.cell(72, 8, " Session", border=1, fill=True)
pdf.cell(16, 8, " Done", border=1, fill=True)
pdf.cell(64, 8, " How it felt (one word is fine)", border=1, fill=True, new_x="LMARGIN", new_y="NEXT")
pdf.set_font("sans", "", 10.5)
for day, session in rows:
    pdf.cell(14, 9, f" {day}", border=1)
    pdf.cell(72, 9, f" {session}", border=1)
    pdf.cell(16, 9, " ☐", border=1)
    pdf.cell(64, 9, "", border=1, new_x="LMARGIN", new_y="NEXT")
pdf.ln(3)
p("When Day 7's box is checked, flip back and compare your two sets of numbers. That's your proof — what changed, in your own numbers — and it took one week.")
# UNCHANGED on purpose (audit F7 — Gavin's ruling pending): the
# email-your-numbers block below is reproduced exactly as delivered.
p("Send us your numbers. Day 1 vs Day 7, email them to flbesttrainer@gmail.com — Gavin reads every one, and (only with your permission) your seven days might be the story that gets a friend off the couch.")

h1("What my in-person clients say")
pdf.set_font("serif", "", 11)
pdf.set_text_color(30, 30, 30)
pdf.multi_cell(0, LH + 0.4, "\"I have been training with Gavin for over six months and have noticed a significant improvement in my strength, toning, balance, and flexibility. Gavin is laser focused on correct technique to avoid injuries.\" — Jackie Berling, 65, Longboat Key — Jackie trains with me in person. This guide is the same coaching, in a format you can do at home.")
pdf.ln(2)

h1("What's next")
p("Seven days proves you can do this. Four weeks changes what your body can do.")
p("Independent for Life — The 4-Week Starter Plan ($149) takes everything in this guide and builds it into a progressive system: 3 sessions a week, each one building on the last, with a full movement library — every exercise with its easier and harder version — so you never wonder \"am I doing this right?\" It's the bridge between these 7 days and the full Independent for Life program.")
p("One honest note: the Starter isn't on sale yet. It opens when the full Independent for Life program launches — nothing here is buyable today, and I'd rather tell you that straight than take your money early. When it opens, the Starter is $149 one time, yours for life. Or you can start with premium membership instead: $37 for your first month, and the Starter comes free with it.")

h1("Doctor discussion checklist (tear off / screenshot this)")
li("☐  I plan to do 10–15 minutes/day of bodyweight exercise: chair-assisted squats, wall push-ups, balance practice, and marching.")
li("☐  I will stop for sharp pain, chest pain, or dizziness, and I will not hold my breath while exerting.")
li("☐  Current medications/conditions my trainer should know about: ___")
li("☐  Doctor's notes or restrictions: ___")
li("☐  Cleared to proceed? Y / N    Date: ___")
pdf.ln(6)
pdf.set_font("sans", "", 9.5)
pdf.set_text_color(90, 90, 90)
pdf.multi_cell(0, 5, "© FL Best Trainer LLC. Share this guide freely with friends and family — that's what it's for.")

pdf.output(OUT)
print(f"wrote {OUT} — {pdf.page_no()} pages")
