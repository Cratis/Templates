// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Column, DataPage, MenuItem } from "@cratis/components/DataPage";
import { AllAuthors } from "Api/Authors/Listing/AllAuthors";
import { MdAdd } from "react-icons/md";

export interface ListingPageProps {
    onRegister(): void;
}

export const ListingPage = ({ onRegister }: ListingPageProps) => {
    return (
        <DataPage
            title="Authors"
            query={AllAuthors}
            dataKey="id"
            emptyMessage="No authors registered yet."
        >
            <DataPage.MenuItems>
                <MenuItem label="Register author" icon={MdAdd} command={onRegister} />
            </DataPage.MenuItems>
            <DataPage.Columns>
                <Column field="name" header="Name" />
                <Column field="id" header="Id" />
            </DataPage.Columns>
        </DataPage>
    );
};
