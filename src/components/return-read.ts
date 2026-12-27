/**
 * True while the page is being read again because the app came back from the background (`useReturnRefresh`):
 * a sheet opened in that moment still shows the values of before (`useAsOpened`).
 */
let reading = false;

export const isReadingAgain = () => reading;
export const setReadingAgain = (on: boolean) => {
  reading = on;
};
