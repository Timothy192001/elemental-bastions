// Every inline SVG shares the document's paint server namespace.
let serial = 0
export const artId = () => 'eb-art-' + ++serial

export function gradient(id: string, colors: string[], axis = 'x2="0" y2="1"'): string {
  return `<linearGradient id="${id}" ${axis}>${colors.map((c, i) =>
    `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
}

export function bronze(id: string): string {
  return gradient(id, ['#814320', '#fff3bf', '#d8954b', '#653619', '#efba70', '#ffedba', '#915028'], 'x2=".42" y2="1"')
}
