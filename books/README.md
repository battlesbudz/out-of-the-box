# Books

The Library's bookcase (library.html) reads `catalog.json` from this
folder. Every book is a folder of its own:

    books/<book-id>/book.html    the book itself: clean HTML the reader
                                 paginates into two-page spreads
                                 (picture books use one
                                 <section class="bpage"> per page)
    books/<book-id>/cover.jpg    the cover shown on the shelf
    books/<book-id>/img-NNN.jpg  the book's illustrations

Books are converted once, at build time, by the library pipeline
(source → convert → shelve by level) from Project Gutenberg,
StoryWeaver / African Storybook (via the Internet Archive) and NASA.
Attribution and licence for every book are recorded in the pipeline's
records and in each picture book's closing credits page.

The preview site ships a starter subset; the full library rides the
Pi's storage. Storybooks the kids make in the Storybook Maker do not
live here — they live on the My Stories shelf, in the box's My Stuff
store, and open in the same reader.
