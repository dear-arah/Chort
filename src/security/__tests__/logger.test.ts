import { logger } from '../logger';

declare const global: { __DEV__: boolean };

afterEach(() => {
  global.__DEV__ = true;
  jest.restoreAllMocks();
});

test('silent when __DEV__ is false', () => {
  global.__DEV__ = false;
  const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
  logger.info('scan_done', { count: 3 });
  logger.warn('scan_slow');
  logger.error('scan_failed', { pages: 1 });
  expect(spy).not.toHaveBeenCalled();
});

test('prints code and numeric data in dev', () => {
  global.__DEV__ = true;
  const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
  logger.info('scan_done', { count: 3, partial: true });
  expect(spy).toHaveBeenCalledWith('[chort] info scan_done {"count":3,"partial":true}');
});

test('rejects string data at the type level', () => {
  const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
  // @ts-expect-error media details (strings) are not loggable
  logger.info('x', { uri: 'content://media/1' });
  expect(spy).toHaveBeenCalled();
});
