/**
 * "Transferir" en el registro abre el formulario; el resto de accesos, el
 * historial. Las props de TransfersSheet no cambian: se avisa por aquí.
 */
let formRequested = false;

export const requestTransferForm = (): void => {
  formRequested = true;
};

export function consumeTransferForm(): boolean {
  const requested = formRequested;
  formRequested = false;
  return requested;
}
