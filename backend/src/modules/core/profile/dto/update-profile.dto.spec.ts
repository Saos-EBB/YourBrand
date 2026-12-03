import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto';

const errs = (birthdate: unknown) =>
  validateSync(plainToInstance(UpdateProfileDto, { birthdate })).filter(
    (e) => e.property === 'birthdate',
  );

describe('UpdateProfileDto.birthdate', () => {
  const years = (n: number, dayOffset = 0) => {
    const d = new Date();
    d.setUTCFullYear(d.getUTCFullYear() - n);
    d.setUTCDate(d.getUTCDate() + dayOffset);
    return d.toISOString().slice(0, 10);
  };

  it.each([
    ['2020-01-01'],
    [years(0, 1)],
    [years(17)],
    [years(18, 1)],
    ['2999-01-01'],
    ['1990-02-31'],
  ])('%s abgelehnt', (b) => expect(errs(b).length).toBeGreaterThan(0));
  it.each([['1990-05-17'], [years(18)], [years(40)]])('%s angenommen', (b) =>
    expect(errs(b)).toHaveLength(0),
  );
});
