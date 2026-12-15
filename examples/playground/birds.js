import { audit } from './penguin-model.js'

const id = name => document.getElementById(name)
const mm = tenths => (tenths / 10).toFixed(1)
const measure = (bird, row, col) =>
  `${mm(bird.length + col - 5)} mm × ${mm(bird.depth + row - 5)} mm`

function ticks(axis, middle, direction) {
  const labels = [1, 6, 11].map(position => {
    const label = document.createElement('span')
    label.textContent = mm(middle + direction * (position - 6))
    if (axis === 'depth') label.style.gridRow = position
    else label.style.gridColumn = position
    return label
  })
  id(axis + 'Ticks').replaceChildren(...labels)
}

function plot(bird) {
  ticks('length', bird.length, 1)
  ticks('depth', bird.depth, -1)
  const map = id('map')
  const jump = id('jump')
  const cells = []
  let selected

  function select(index) {
    if (selected) {
      selected.tabIndex = -1
      selected.setAttribute('aria-pressed', 'false')
    }
    selected = cells[index]
    selected.tabIndex = 0
    selected.setAttribute('aria-pressed', 'true')
    const { row, col, species } = selected.dataset
    id('selection').textContent = measure(bird, Number(row), Number(col))
    id('winner').textContent = species
    const showChange = !bird.stable && species === bird.match
    jump.textContent = showChange ? 'Show a different match' : 'Return to the observation'
    jump.disabled = bird.stable && index === 60
    jump.onclick = () => select(showChange ? cells.findIndex(c => c.dataset.species !== bird.match) : 60)
  }

  // Higher depths go at the top. Keep only one square in the Tab order.
  for (let row = 10; row >= 0; row--) {
    for (let col = 0; col <= 10; col++) {
      const index = cells.length
      const species = bird.grid[row][col]
      const cell = document.createElement('button')
      cell.dataset.row = row
      cell.dataset.col = col
      cell.dataset.species = species
      cell.textContent = species[0]
      cell.tabIndex = -1
      cell.setAttribute('aria-pressed', 'false')
      if (index === 60) cell.className = 'origin'
      const prefix = index === 60 ? 'Observed bill, ' : ''
      cell.setAttribute('aria-label', prefix + measure(bird, row, col) + ', ' + species)
      cell.onclick = () => select(index)
      cell.onkeydown = event => {
        const move = { ArrowLeft: col > 0 && -1, ArrowRight: col < 10 && 1,
          ArrowUp: row < 10 && -11, ArrowDown: row > 0 && 11 }
        if (!Object.hasOwn(move, event.key)) return
        event.preventDefault()
        if (move[event.key]) {
          select(index + move[event.key])
          selected.focus()
        }
      }
      cells.push(cell)
    }
  }
  map.replaceChildren(...cells)
  select(60)
}

function display(records) {
  const picker = id('bird')
  for (const bird of records) picker.add(new Option('#' + bird.id, String(bird.id)))

  function show(number) {
    const index = records.findIndex(r => r.id === number)
    const bird = records[index]
    picker.value = String(number)
    id('position').textContent = `${index + 1} of ${records.length}`
    id('previous').disabled = index === 0
    id('nextBird').disabled = index === records.length - 1
    const other = number === 112 ? 110 : 112
    id('other').textContent = 'Try #' + other
    id('other').onclick = () => show(other)
    id('recorded').textContent = bird.species
    id('observed').textContent = `At ${measure(bird, 5, 5)}, the closest profile is ${bird.match}.`
    id('changes').textContent = bird.changes + ' of 121'
    id('summary').textContent = bird.stable
      ? `Every pair in the grid still gives ${bird.match}.`
      : 'At least one nearby pair has a different closest profile.'
    id('lesson').textContent = bird.match !== bird.species
      ? 'The original match disagrees with the field record. A decision can stay the same and still be wrong.'
      : 'Try record #112. Does a match that holds across the grid always agree with the field record?'
    plot(bird)
  }

  picker.onchange = () => show(Number(picker.value))
  id('previous').onclick = () => show(records[picker.selectedIndex - 1].id)
  id('nextBird').onclick = () => show(records[picker.selectedIndex + 1].id)
  id('reset').onclick = () => show(110)
  show(110)
  id('reset').disabled = false
  id('loading').hidden = true
  id('panel').hidden = false
}

async function load() {
  const response = await fetch(new URL('../data/penguins.csv', import.meta.url))
  if (!response.ok) throw Error('Missing observation data')
  display(audit(await response.text()).records)
}

load().catch(error => {
  id('loading').textContent = 'Could not verify the records. Run npm run build and npm run play, then reload.'
  console.error(error)
})
