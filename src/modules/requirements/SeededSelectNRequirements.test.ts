import SeededRand from '../utilities/SeededRand';
import GameHelper from '../GameHelper';
import * as PokemonHelper from '../pokemons/PokemonHelper';
import PokemonDefeatedSelectNRequirement from './PokemonDefeatedSelectNRequirement';
import SeededDateSelectNRequirement from './SeededDateSelectNRequirement';

// Checking these requirements used to reseed the shared SeededRand as a side effect.
// In ACSRQ, route/town unlock checks reach dungeon boss requirements like these, which
// hijacked quest generation mid-sequence so every refresh gave the same quest list.
describe('Seeded select-N requirements leave SeededRand alone', () => {
    const easterPikachuId = PokemonHelper.getPokemonByName('Pikachu (Easter)').id;
    let defeated = 0;

    beforeAll(() => {
        (globalThis as any).App = {
            game: { statistics: { pokemonDefeated: { [easterPikachuId]: () => defeated } } },
        };
    });

    afterAll(() => {
        delete (globalThis as any).App;
    });

    // What the requirement selects, computed the way it always has been
    const selected = (seed: () => void, index: number, total: number, select: number) => SeededRand.isolated(() => {
        seed();
        return +SeededRand.shuffleArray([...Array(total).keys()]).slice(0, select).includes(index);
    });

    it.each([0, 7, 1234])('PokemonDefeatedSelectNRequirement (defeated %i)', (count) => {
        defeated = count;
        for (let index = 0; index < 6; index++) {
            SeededRand.seed(987654);
            SeededRand.next();
            const state = SeededRand.state;

            const progress = new PokemonDefeatedSelectNRequirement('Pikachu (Easter)', index, 6, 1).getProgress();

            expect(SeededRand.state).toBe(state);
            expect(progress).toBe(selected(() => SeededRand.seed(count), index, 6, 1));
        }
    });

    it('SeededDateSelectNRequirement', () => {
        for (let index = 0; index < 28; index++) {
            SeededRand.seed(987654);
            SeededRand.next();
            const state = SeededRand.state;

            const progress = new SeededDateSelectNRequirement(index, 28, 2).getProgress();

            expect(SeededRand.state).toBe(state);
            expect(progress).toBe(selected(() => SeededRand.seedWithDate(GameHelper.today()), index, 28, 2));
        }
    });
});
