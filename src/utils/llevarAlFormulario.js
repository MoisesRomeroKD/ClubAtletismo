// Al pulsar "Editar" en una lista, el formulario se llena arriba de la página; en celular (o con la lista
// larga) la persona no lo veía y parecía que el botón no hacía nada. Esto lleva la vista al formulario y
// pone el cursor en su primer campo. Uso: const formRef = useRef(null); <form ref={formRef} ...>;
// en el editar: llevarAlFormulario(formRef).
export function llevarAlFormulario(ref) {
  // Espera a que se dibuje el formulario con los datos (o a que aparezca, si estaba oculto).
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const formulario = ref?.current;
    if (!formulario) return;
    formulario.scrollIntoView({ behavior: 'smooth', block: 'start' });
    formulario.querySelector('input:not([type="hidden"]), select, textarea')?.focus({ preventScroll: true });
  }));
}
