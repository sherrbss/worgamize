import type { ReactNode } from "react";

const SECTIONS = [
  { id: "start", label: "Start" },
  { id: "using", label: "Using it" },
  { id: "features", label: "While you arrange" },
  { id: "privacy", label: "Your photos" },
] as const;

export function Guide() {
  return (
    <div className="h-full overflow-y-auto bg-[#e6e1d6]">
      <article className="mx-auto max-w-3xl px-8 py-10">
        <p className="text-[11px] font-medium tracking-[0.14em] text-[#746d64] uppercase">Guide</p>
        <h1 className="mt-2 font-display text-4xl leading-none text-[#221f1b]">How to hang a wall</h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-[#746d64]">
          Measure the wall, photograph what you already own, then place each piece at its real size.
        </p>
        <nav aria-label="Guide sections" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {SECTIONS.map((section) => (
            <a key={section.id} href={`#${section.id}`} className="text-[#a24b2c] underline-offset-2 hover:underline">
              {section.label}
            </a>
          ))}
        </nav>

        <Section id="start" title="Start">
          <ol className="flex list-none flex-col gap-5 p-0">
            <Step n={1} title="Set the wall">
              Open the wall name at the top of the left sidebar and set the width and height of the wall you are hanging on. Pick a color if you want the plan to match the room.
            </Step>
            <Step n={2} title="Add the things that are already there">
              Use the Add row for a TV, window, shelf, cabinet, or a blank space where something else has to stay. Size and place each one before you hang prints around them.
            </Step>
            <Step n={3} title="Photograph each piece on your iPhone">
              Take the photo, measure the piece, then save the measurement in the photo’s caption. On the photo, swipe up, tap Caption, and type the measurement.
            </Step>
            <Step n={4} title="AirDrop them to your computer">
              Send the photos to the computer where Worgamize is open. The caption stays with the photo, so the measurement is there when you need it.
            </Step>
            <Step n={5} title="Drop them into Gallery">
              Open the Gallery tab and drag the photos in. Upload works too, and you can drop them anywhere on the page. iPhone photos, including HEIC, are fine.
            </Step>
            <Step n={6} title="Enter each size">
              Open a print and type the width and height from the caption. The size is the outside of the piece. If the photo already shows the frame, leave Already framed checked.
            </Step>
          </ol>
        </Section>

        <Section id="using" title="Using it">
          <Block title="Design and Gallery">
            Design is the room. The plan shows each wall side by side, and the room joins those walls in 3D. Switch them with the control at the top right of the canvas. Gallery is every print, drawn at its real proportions. Prints already hung are marked On wall. Sort by when it was added, name, width, height, or size, and use Scale to shrink the grid when you want more on screen. The library on the left stays available in both tabs.
          </Block>
          <Block title="Projects">
            Projects, at the top of the left sidebar, lists every room. Open one and you are back in the editor. A project can be a single wall, an L with the corner on the left, an L with the corner on the right, or a U. Each wall has its own width and height. The plan lays them next to each other. The room view connects them. Your prints stay in one shared library.
          </Block>
          <Block title="Putting a piece on the wall">
            From Design, drag a print from the library onto the wall. From either tab, click a print and choose Hang. Hang closes the photo and switches to Design, with the piece selected. If the photo is already framed, the wall frame starts off so you do not add a second one. You can turn Framed on or off for any piece after it is hung.
          </Block>
          <Block title="Editing a print">
            Click a print in the library or the gallery. The photo opens over the left and center, and the right side becomes the editor: name, description, width, height, and whether the photo already includes a frame. Hang places it. Remove deletes it from the library. A piece already on the wall is edited by selecting it. The right sidebar then has its outer size, the wall frame, mat, and position.
          </Block>
        </Section>

        <Section id="features" title="While you arrange">
          <Block title="Inches and centimeters">
            The in and cm switch in the top bar changes every measurement on the wall, in the library, and in the gallery. The stored size does not change. Only the numbers you read and type do.
          </Block>
          <Block title="Lock and randomize">
            Lock a print from the wall list or the right sidebar and it stays where it is. TVs, windows, shelves, cabinets, and blank spaces always stay put. Randomize, under the library, restacks the unlocked prints across the open wall. Each run is a different arrangement, and pieces stay at least 2 inches apart. Offset staggers tops and bottoms, Columns lines prints up on shared centers, and Aligned gives each row one center line. Stagger sets how far those edges jump, and Balance sets how evenly small and large frames share the wall. Spacing, size rhythm, and frame colors can be changed before each run. Print sizes stay as measured, and frame colors change only on prints that already use a wall frame. Undo puts the previous arrangement back.
          </Block>
          <Block title="Selecting">
            Hold Shift and drag across prints to select several. The right sidebar can frame them, lock them, or remove them together. Hold Command and drag to mark an area of the wall. Randomize then rearranges the unlocked prints in that area, with the same spacing, alignment, stagger, balance, grouping, and frame choices, plus a target size of small, medium, large, or mixed. Escape clears either selection.
          </Block>
          <Block title="Gallery select">
            Select, at the top of the gallery, lets you click several photos. Add to wall hangs them, and Delete removes them from the library. Pieces already on a wall stay there. Escape clears the selection and turns Select off.
          </Block>
          <Block title="Gaps">
            Gaps draws the space between pieces, and from each piece to the edge of the wall. Turn it off when you want a clean look at the arrangement. The G key toggles it while you are in Design.
          </Block>
        </Section>

        <Section id="privacy" title="Your photos stay on this device">
          <p className="text-sm leading-6 text-[#221f1b]">
            Worgamize collects no data. Nothing is uploaded. Prints, photos, and projects are stored in this browser, so a project on this computer is not on your phone or another computer. Clearing this site’s data, or using a private window, starts you over.
          </p>
        </Section>
      </article>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-8 border-t border-[#d9d2c6] pt-8">
      <h2 className="font-display text-[1.7rem] leading-none text-[#221f1b]">{title}</h2>
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#221f1b] text-sm text-[#f6f3ed]">{n}</span>
      <div className="min-w-0 pt-0.5">
        <h3 className="text-sm font-medium text-[#221f1b]">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-[#746d64]">{children}</p>
      </div>
    </li>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-medium text-[#221f1b]">{title}</h3>
      <p className="mt-1 text-sm leading-6 text-[#746d64]">{children}</p>
    </div>
  );
}
