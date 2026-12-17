// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { RegisterDialog } from './Registration';
import { ListingPage } from './Listing';
import { useDialog } from '@cratis/arc.react/dialogs';

export const Authors = () => {
    const [RegistrationDialog, showRegistrationDialog] = useDialog(RegisterDialog);

    return (
        <>
            <ListingPage onRegister={() => { void showRegistrationDialog(); }} />
            <RegistrationDialog />
        </>
    );
};
