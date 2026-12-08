declare module 'openchemlib/full' {
  export class Molecule {
    static fromSmiles(smiles: string): Molecule;
    static fromMolfile(molfile: string): Molecule;
    inventCoordinates(): void;
    toMolfile(): string;
    toIsomericSmiles(): string;
  }
}
